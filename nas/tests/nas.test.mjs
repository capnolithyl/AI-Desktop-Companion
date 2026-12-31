import "./local-tool-protocol.test.mjs";
import "../../src/memory-retrieval.test.mjs";
import "../../src/memory-budget.test.mjs";
import "../../src/session-memory.test.mjs";
import "../../tests/assistant-instructions.test.mjs";
import "../../src/runtime-context.test.mjs";
import "../../src/evidence-verification.test.mjs";
// Run the original desktop regression suites against the same shared modules.
import "../../src/notion-knowledge.test.mjs";
import "../../src/notion-reading.test.mjs";
import {publicIPv4,webURL,searchResults,readWeb,researchTurn,researchSettings} from "../research.mjs";
import {providerSettings,boundedHistory} from "../provider-settings.mjs";
import {updateControl} from "../update-control.mjs";
import {nasActivity} from "../../src/web/nas-activity.ts";
import {memoryNotice} from "../../src/web/memory-notifications.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openStore, recall } from "../storage.mjs";
import { makeServer } from "../server.mjs";
import { statsToken } from "../beholder-stats.mjs";
import { workshopToken } from "../workshop-tasks.mjs";
import { briefingToken } from "../briefing-remark.mjs";
import { generateReply, providerConfig } from "../providers.mjs";
import { exportCompanionProfile, DEFAULT_COMPANION_PROFILE } from "../../src/companion-profile.ts";

test("NAS storage preserves and reuses desktop-compatible SQLite records",()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-nas-"));
  try {
    const path=join(root,"mikan-memory.sqlite3"), store=openStore(path);
    const chat=store.newConversation();
    store.append(chat.id,"user","What is my favorite music?");
    store.append(chat.id,"assistant","Tell me more.");
    store.addMemory("My favorite band is Shadows Fall.");
    assert.equal(store.messages(chat.id).length,2);
    assert.match(recall(store,"favorite band")[0],/Shadows Fall/);
    store.db.close();
    const reopened=openStore(path);
    assert.equal(reopened.messages(chat.id).length,2);
    assert.equal(reopened.listMemories().length,1);
    reopened.saveProfile({...DEFAULT_COMPANION_PROFILE,personality:{...DEFAULT_COMPANION_PROFILE.personality,flirtiness:95}});
    reopened.db.close();
    const again=openStore(path);
    assert.equal(again.getProfile().personality.flirtiness,95);
    again.db.close();
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("NAS history preserves insertion order for messages with identical timestamps",()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation();
    const first=store.append(chat.id,"user","First");
    const second=store.append(chat.id,"assistant","Second");
    const third=store.append(chat.id,"user","Third");
    store.db.prepare("UPDATE messages SET created_at=? WHERE conversation_id=?").run(1700000000000,chat.id);
    assert.deepEqual(store.messages(chat.id).map(m=>m.id),[first.id,second.id,third.id]);
    assert.deepEqual(store.messages(chat.id,2).map(m=>m.id),[second.id,third.id]);
    assert.equal(store.messages(chat.id,1)[0].id,third.id);
    assert.ok(!("insertion_order" in store.messages(chat.id)[0]));
  }finally{store.db.close();}
});

test("NAS HTTP requires a key, streams replies and persists them",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-api-"));
  const store=openStore(join(root,"db.sqlite3"));
  const key="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const server=makeServer({
    store,key,config:{provider:"nvidia",model:"test",key:"not-a-real-provider-key"},
    generate:async ({history,onDelta,system})=>{
      assert.match(system,/Flirtiness 95\/100/);
      assert.match(system,/PERSONAL DETAIL ACCURACY/);assert.match(system,/CONVERSATION FOCUS/);assert.match(system,/America\/Detroit/);
      assert.match(system,/Never call me by my name/);
      assert.equal(history.at(-1).content,"Testing one two");
      onDelta("Me");onDelta("ow!");
      return "Meow!";
    }
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  try {
    const page=await fetch(base+"/legacy");
    assert.equal(page.status,200);
    const csp=page.headers.get("content-security-policy");
    const connect=csp.split(";").map(part=>part.trim()).find(part=>part.startsWith("connect-src "));
    assert.equal(connect,"connect-src 'self' data:");
    assert.match(csp,/script-src 'self';/);
    assert.equal((await fetch(base+"/api/status")).status,401);
    const statsHeaders={Authorization:"Bearer "+statsToken(key)};
    assert.equal((await fetch(base+"/api/beholder/stats")).status,401);
    const metrics=await fetch(base+"/api/beholder/stats",{headers:statsHeaders});assert.equal(metrics.status,200);assert.equal((await metrics.json()).schema,1);
    assert.equal((await fetch(base+"/api/profile",{headers:statsHeaders})).status,401);
    assert.equal((await fetch(base+"/api/beholder/stats",{method:"POST",headers:statsHeaders})).status,401);
    const briefHeaders={Authorization:"Bearer "+briefingToken(key),"Content-Type":"application/json"};
    assert.equal((await fetch(base+"/api/briefing/remark",{headers:statsHeaders})).status,401);
    assert.equal((await fetch(base+"/api/briefing/remark",{headers:{Authorization:"Bearer "+key}})).status,401);
    assert.equal((await fetch(base+"/api/profile",{headers:briefHeaders})).status,401);
    assert.equal((await fetch(base+"/api/beholder/stats",{headers:briefHeaders})).status,401);
    const brief=await fetch(base+"/api/briefing/remark",{headers:briefHeaders});
    assert.equal(brief.status,200);assert.equal((await brief.json()).enabled,false);
    assert.equal((await fetch(base+"/api/briefing/remark",{method:"POST",headers:briefHeaders,body:JSON.stringify({email:"private"})})).status,400);
    const workshopHeaders={Authorization:"Bearer "+workshopToken(key)};
    const workshop=await fetch(base+"/api/workshop/tasks",{headers:workshopHeaders});
    assert.equal(workshop.status,200);
    assert.equal(workshop.headers.get("cache-control"),"no-store");
    assert.deepEqual(await workshop.json(),{schema:1,status:"disabled",snapshot:null});
    assert.equal((await fetch(base+"/api/workshop/tasks",{headers:statsHeaders})).status,401);
    assert.equal((await fetch(base+"/api/profile",{headers:workshopHeaders})).status,401);
    assert.equal((await fetch(base+"/api/workshop/tasks",{method:"POST",headers:workshopHeaders})).status,405);
    const headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
    assert.equal((await fetch(base+"/api/profile")).status,401);
    assert.equal((await fetch(base+"/api/library")).status,401);
    assert.equal((await fetch(base+"/api/learning")).status,401);
    assert.equal((await fetch(base+"/api/learning",{headers})).status,200);
    assert.equal((await fetch(base+"/api/library",{method:"POST",headers,body:JSON.stringify({action:"addFact",args:{fact:"A new owner-approved test fact"}})})).status,200);
    const library=await (await fetch(base+"/api/library",{headers})).json();
    assert.equal(library.facts[0].fact,"A new owner-approved test fact");
    store.library.execute("pinFact",{id:library.facts[0].id,pinned:true});
    assert.equal((await fetch(base+"/api/library",{method:"POST",headers,body:JSON.stringify({action:"constructor"})})).status,400);
    const profile=exportCompanionProfile({...DEFAULT_COMPANION_PROFILE,
      personality:{...DEFAULT_COMPANION_PROFILE.personality,flirtiness:95},
      communication:{...DEFAULT_COMPANION_PROFILE.communication,customGuidance:"Never call me by my name"}});
    assert.equal((await fetch(base+"/api/profile",{method:"PUT",headers,body:JSON.stringify(profile)})).status,200);
    const stored=await (await fetch(base+"/api/profile",{headers})).json();
    assert.equal(stored.profile.personality.flirtiness,95);
    const created=await (await fetch(base+"/api/conversations",{method:"POST",headers,body:"{}"})).json();
    const res=await fetch(base+"/api/chat",{method:"POST",headers,
      body:JSON.stringify({conversationId:created.id,text:"Testing one two"})});
    assert.equal(res.status,200);
    const events=await res.text();
    assert.match(events,/event: delta/);
    assert.match(events,/event: done/);
    const saved=await (await fetch(base+"/api/conversations/"+created.id+"/messages",{headers})).json();
    assert.deepEqual(saved.messages.map(x=>x.role),["user","assistant"]);
    assert.equal(saved.messages.at(-1).content,"Meow!");
    assert.equal((await fetch(base+"/api/memories",{headers:{Authorization:"Bearer wrong"}})).status,401);
    const activity=await (await fetch(base+"/api/learning/diagnostics/"+created.id,{headers})).json();
    assert.ok(!activity.events.some(e=>e.kind==="recall"&&e.payload.lines.some(line=>line.includes("A new owner-approved test fact"))),"Unrelated pins must not enter ordinary chat");
    assert.equal((await fetch(base+"/api/learning/diagnostics/"+created.id)).status,401);
    // Complete exports stay private and are independent of the 80-message UI window.
    for(let i=0;i<90;i++)store.append(created.id,"user","Export message "+i);
    for(let i=0;i<110;i++)store.learning.recordSearch(created.id,saved.messages[1].id,{title:"Export event "+i,detail:"",lines:[]});
    const exportPath=base+"/api/conversations/"+created.id+"/export";
    assert.equal((await fetch(exportPath)).status,401);
    const exported=await (await fetch(exportPath,{headers})).json();
    assert.equal(exported.messages.length,92);
    assert.equal(exported.messages[0].id,saved.messages[0].id);
    assert.equal(exported.messages.at(-1).content,"Export message 89");
    assert.ok(exported.memoryEvents.length>=110);
    assert.equal(exported.conversation,created.id);
    assert.ok(!JSON.stringify(exported).includes(key));
    assert.equal((await (await fetch(base+"/api/conversations/"+created.id+"/messages",{headers})).json()).messages.length,80);
    assert.equal((await fetch(base+"/api/conversations/missing/export",{headers})).status,404);

  } finally {
    await new Promise(resolve=>server.close(resolve));store.db.close();
    rmSync(root,{recursive:true,force:true});
  }
});

test("provider settings require valid selected credentials",()=>{
  assert.throws(()=>providerConfig({MIKAN_PROVIDER:"nvidia"}),/API key/);
  const c=providerConfig({MIKAN_PROVIDER:"openrouter",MIKAN_MODEL:"openrouter/free",OPENROUTER_API_KEY:"123456789012"});
  assert.equal(c.provider,"openrouter");
});

test("OpenAI-compatible streaming parser forwards only assistant output",async()=>{
  const events='data: {"model":"actual/free-model","choices":[{"delta":{"content":"Hello"}}]}\n\n'+
    'data: {"choices":[{"delta":{"content":" there"}}]}\n\n'+'data: [DONE]\n\n';
  const chunks=[],models=[];
  const answer=await generateReply({
    config:{provider:"nvidia",model:"test-model",key:"some-secret-key"},
    system:"You are Mikan",history:[{role:"user",content:"Hi"}],
    onDelta:t=>chunks.push(t),onModel:m=>models.push(m),
    fetchImpl:async()=>new Response(events,{status:200,headers:{"Content-Type":"text/event-stream"}})
  });
  assert.equal(answer,"Hello there");
  assert.deepEqual(chunks,["Hello"," there"]);assert.deepEqual(models,["actual/free-model"]);
});

test("structured memory library preserves categories, pins, canon and interests; conversions roll back",()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-library-")),store=openStore(join(root,"memory.sqlite3"));
  const call=(action,args={})=>store.library.execute(action,args);
  try{
    const item={fact:"I love Shadows Fall",category:"preferences",tags:["metal"],pinned:true};
    assert.deepEqual(call("importFacts",{items:[item,item]}),{inserted:1,duplicates:1});
    const fact=call("snapshot").facts[0];
    assert.equal(fact.importance,95);assert.deepEqual(fact.tags,["metal"]);
    call("addCanon",{item:{category:"favorites",label:"Favorite band",value:"Finntroll"}});
    const band={name:"Shadows Fall",kind:"band",status:"favorite",rating:10,notes:"",tags:["metal"]};
    call("importInterests",{items:[band]});
    assert.throws(()=>call("moveFact",{id:fact.id,item:band}),/already exists/);
    assert.equal(call("snapshot").facts.length,1);
    const self=store.library.context("What is your favorite band?",null).text;
    assert.match(self,/Finntroll/);assert.doesNotMatch(self,/OWNER'S STRUCTURED INTEREST COLLECTION/);
    const old=store.newConversation(),current=store.newConversation();
    store.append(old.id,"user","The Beholder project is using Synology");
    store.append(old.id,"assistant","Fabricated unsupported claim about Synology");
    const recalled=store.library.context("What did we discuss about Synology?",current.id).text;
    assert.match(recalled,/The Beholder project is using Synology/);assert.doesNotMatch(recalled,/Fabricated unsupported claim/);
    call("deleteChat",{id:old.id});
    assert.doesNotMatch(store.library.context("What did we discuss about Synology?",current.id).text,/The Beholder project/);
    assert.throws(()=>call("constructor"),/Unknown memory operation/);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});


test("NAS learning follows model decisions while enforcing consent, evidence and review",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-learn-")),store=openStore(join(root,"memory.sqlite3"));
  const c=store.newConversation(),l=store.learning;
  const turn=(u,a)=>[store.append(c.id,"user",u),store.append(c.id,"assistant",a)];
  const response=async facts=>l.processNext(async()=>JSON.stringify({facts,interests:[],canon:[]}),{});
  const fact=(fact,evidence,extra={})=>({fact,evidence,scope:"long_term",action:"save",category:"preferences",tags:[],...extra});
  try{
    assert.equal(l.enqueue(...turn("I love coffee","Nice!"),c.id),false);
    l.setSettings({user:true,character:false});
    assert.equal(l.enqueue(...turn("My password is abc123","Okay"),c.id),false);
    assert.equal(l.enqueue(...turn("I love coffee","Nice!"),c.id),true);
    await response([fact("Coffee is a drink the user loves","I love coffee",{tags:["coffee"]}),fact("The user likes tea","I love tea"),fact("The user likes coffee","I love coffee",{action:"skip"})]);
    const record=store.library.execute("snapshot",{}).facts[0];
    assert.equal(record.fact,"Coffee is a drink the user loves");assert.deepEqual(record.tags,["coffee"]);
    assert.equal(l.getStatus().lastOutcome.saved,1);
    l.enqueue(...turn("Actually, I prefer tea instead of coffee","Got it"),c.id);
    await response([fact("The user prefers tea instead of coffee","Actually, I prefer tea instead of coffee",{relatedId:record.id,action:"save"})]);
    const review=l.getStatus().reviews[0];assert.equal(review.targetId,record.id);
    assert.equal(store.library.execute("snapshot",{}).facts[0].fact,record.fact);
    l.resolve(review.id,"accept");
    assert.equal(store.library.execute("snapshot",{}).facts[0].fact,"The user prefers tea instead of coffee");
    assert.equal(l.getStatus().history.length,1);
    l.enqueue(...turn("I like pizza","Good"),c.id);
    await response([fact("The user likes pizza","I like pizza",{relatedId:99999}),fact("The user likes pizza","I like pizza",{scope:"session"})]);
    assert.equal(l.getStatus().lastOutcome.saved,0);
    l.enqueue(...turn("I like pizza","Good"),c.id);
    await l.processNext(async()=>{throw Error("quota");},{});
    assert.equal(l.getStatus().failed,1);assert.equal(l.retry().count,1);
    l.setSettings({user:false,character:false});assert.equal(l.getStatus().queued,0);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("NAS extraction separates canon and interests, protects existing records and resumes queued work",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-learn-media-")),path=join(root,"memory.sqlite3");
  let store=openStore(path);
  try{
    store.learning.setSettings({user:true,character:true});
    const c=store.newConversation();
    const enqueue=(u,a)=>store.learning.enqueue(store.append(c.id,"user",u),store.append(c.id,"assistant",a),c.id);
    const run=async data=>store.learning.processNext(async()=>JSON.stringify({facts:[],interests:[],canon:[],...data}),{});
    const band={name:"Example Band",kind:"band",status:"favorite",evidence:"My favorite band is Example Band",action:"save",scope:"long_term"};
    enqueue("My favorite band is Example Band","Nice!");
    await run({interests:[band]});
    let s=store.library.execute("snapshot",{});
    assert.equal(s.interests[0].status,"favorite");
    store.library.execute("editInterest",{id:s.interests[0].id,item:{...s.interests[0],rating:9,notes:"Keep this"}});
    enqueue("I like Example Band","Nice!");
    await run({interests:[{...band,status:"like",evidence:"I like Example Band",action:"skip"}]});
    assert.equal(store.learning.getStatus().reviews.length,0);
    enqueue("I no longer enjoy Example Band","Got it");
    await run({interests:[{...band,status:"dislike",evidence:"I no longer enjoy Example Band"}]});
    assert.equal(store.learning.getStatus().reviews.length,1);
    assert.equal(store.library.execute("snapshot",{}).interests[0].status,"favorite");
    enqueue("What is your favorite color?","I have always been drawn to orange.");
    await run({canon:[{category:"favorites",label:"Favorite color",value:"orange",evidence:"I have always been drawn to orange.",action:"save",scope:"long_term"}]});
    s=store.library.execute("snapshot",{});
    assert.equal(s.characterFacts[0].value,"orange");assert.equal(s.facts.length,0);assert.equal(s.interests[0].rating,9);
    enqueue("I love tea","Nice!");
    store.db.close();store=openStore(path);
    assert.equal(store.learning.settings().user,true);assert.equal(store.learning.getStatus().queued,1);
    await run({facts:[{fact:"The user loves tea",evidence:"I love tea",action:"save",scope:"long_term",category:"preferences",tags:[]}]});
    assert.equal(store.library.execute("snapshot",{}).facts[0].fact,"The user loves tea");
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("Natural banter, hypothetical statements and contextual answers all reach the semantic model",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-semantic-")),store=openStore(join(root,"memory.sqlite3"));
  try{
    const c=store.newConversation(),l=store.learning;
    l.setSettings({user:true,character:true});
    const enqueue=(u,a="Nice!")=>l.enqueue(store.append(c.id,"user",u),store.append(c.id,"assistant",a),c.id);
    const exact="one of my favorite foods is Schnitzel. imagine that a german who likes schnitzel";
    const proposed={fact:"One of the user's favorite foods is Schnitzel",evidence:"one of my favorite foods is Schnitzel",action:"save",scope:"long_term",category:"preferences",tags:["food"]};
    let calls=0;
    assert.equal(enqueue(exact),true);
    await l.processNext(async req=>{calls++;const input=JSON.parse(req.history[0].content);assert.equal(input.currentUser,exact);return JSON.stringify({facts:[proposed],interests:[],canon:[]});},{});
    assert.equal(calls,1);
    assert.equal(store.library.execute("snapshot",{}).facts[0].fact,proposed.fact);
    assert.equal(l.getStatus().lastOutcome.saved,1);
    enqueue(exact);
    await l.processNext(async()=>JSON.stringify({facts:[proposed],interests:[],canon:[]}),{});
    assert.equal(l.getStatus().lastOutcome.saved,0);
    for(const phrase of ["Imagine that my favorite food is lobster","Pretend I love coffee","I am testing a feature today","Thanks!","My favorite food is sushi. But actually I hate sushi."]){
      assert.equal(enqueue(phrase),true);
      await l.processNext(async req=>{assert.equal(JSON.parse(req.history[0].content).currentUser,phrase);return JSON.stringify({facts:[],interests:[],canon:[]});},{});
    }
    enqueue("What else should we talk about?","What flavor of ice cream do you like best?");
    await l.processNext(async()=>JSON.stringify({facts:[],interests:[],canon:[]}),{});
    enqueue("Vanilla, hands down");
    await l.processNext(async req=>{
      const input=JSON.parse(req.history[0].content);
      assert.ok(input.recent.some(m=>m.content==="What flavor of ice cream do you like best?"));
      assert.ok(input.existing.facts.some(f=>f.fact===proposed.fact));
      return JSON.stringify({facts:[{fact:"The user prefers vanilla ice cream",evidence:"Vanilla, hands down",scope:"long_term",action:"save",category:"preferences",tags:["food"]}],interests:[],canon:[]});
    },{});
    assert.equal(store.library.execute("snapshot",{}).facts.length,1);
    const review=l.getStatus().reviews.find(r=>r.description==="The user prefers vanilla ice cream");assert.ok(review);l.resolve(review.id,"accept");
    assert.equal(store.library.execute("snapshot",{}).facts.length,2);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("committed memory outcomes and failures are delivered once per cursor",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-events-")),store=openStore(join(root,"memory.sqlite3"));
  try{
    const c=store.newConversation(),l=store.learning;
    l.setSettings({user:true,character:false});
    const baseline=l.events();
    const enqueue=u=>l.enqueue(store.append(c.id,"user",u),store.append(c.id,"assistant","Nice!"),c.id);
    enqueue("I like pears");
    await l.processNext(async()=>JSON.stringify({facts:[{fact:"The user likes pears",evidence:"I like pears",action:"save",scope:"long_term",category:"preferences",tags:[]}],interests:[],canon:[]}),{});
    const first=l.events(baseline.cursor);
    assert.equal(first.items.length,2);assert.equal(first.items[0].kind,"queued");assert.equal(first.items[1].payload.saved,1);
    assert.match(memoryNotice(first.items).message,/Remembered: The user likes pears/);
    assert.equal(store.library.execute("snapshot",{}).facts[0].fact,"The user likes pears");
    assert.deepEqual(l.events(first.cursor).items,[]);
    enqueue("Thanks");await l.processNext(async()=>JSON.stringify({facts:[],interests:[],canon:[]}),{});
    enqueue("I like tea");await l.processNext(async()=>{throw Error("synthetic private upstream failure");},{});
    const next=l.events(first.cursor);
    assert.equal(next.items.length,4);assert.equal(next.items[1].payload.saved,0);assert.equal(next.items[3].kind,"failed");assert.equal(next.items[3].payload.stage,"provider");
    assert.equal(memoryNotice(next.items.slice(0,2)),null);assert.equal(memoryNotice(next.items).warning,true);
    assert.equal(l.diagnostics(c.id).length,6);assert.ok(!JSON.stringify(next).includes("synthetic private"));
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("NAS activity persists across reconnect and stays conversation-scoped",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-activity-")),path=join(root,"db.sqlite3");
  let store=openStore(path);
  try{
    const chat=store.newConversation(),other=store.newConversation();
    store.learning.setSettings({user:true,character:false});
    const user=store.append(chat.id,"user","I love apricots"),assistant=store.append(chat.id,"assistant","Nice!");
    store.learning.recordRecall(chat.id,assistant.id,["Earlier saved context"]);
    store.learning.enqueue(user,assistant,chat.id);
    assert.ok(nasActivity(store.learning.diagnostics(chat.id)).some(e=>e.title==="Memory check queued"));
    await store.learning.processNext(async()=>JSON.stringify({facts:[{fact:"The user loves apricots",evidence:"I love apricots",action:"save",scope:"long_term",category:"preferences",tags:[]}],interests:[],canon:[]}),{});
    const entries=nasActivity(store.learning.diagnostics(chat.id));
    assert.ok(entries.some(e=>e.title==="Memory saved"&&e.lines.includes("The user loves apricots")));
    assert.ok(entries.some(e=>e.title==="Memory recalled"&&e.lines.includes("Earlier saved context")));
    assert.ok(!entries.some(e=>e.title==="Memory check queued"));
    assert.deepEqual(nasActivity(store.learning.diagnostics(other.id)),[]);
    const oldCursor=store.learning.events().cursor;
    store.db.prepare("DELETE FROM nas_learning_events WHERE kind='outcome' AND conversation_id=?").run(chat.id);
    store.db.close();store=openStore(path);
    assert.ok(nasActivity(store.learning.diagnostics(chat.id)).some(e=>e.title==="Memory saved"));
    assert.ok(store.learning.events().cursor>oldCursor);
    const recovered=store.learning.events().cursor;
    store.db.close();store=openStore(path);
    assert.equal(store.learning.events().cursor,recovered);
    assert.equal(nasActivity(store.learning.diagnostics(chat.id)).filter(e=>e.title==="Memory saved").length,1);
    store.library.execute("deleteChat",{id:chat.id});
    assert.deepEqual(store.learning.diagnostics(chat.id),[]);
    assert.equal(store.learning.events().cursor,recovered);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("maintenance gate prevents writes and reports idle while allowing health and status",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-maintenance-")),store=openStore(join(root,"db.sqlite3"));
  const maintenanceFile=join(root,"maintenance"),key="0123456789abcdef0123456789abcdef";
  const server=makeServer({store,key,maintenanceFile,config:{provider:"nvidia",model:"test",key:"not-a-real-provider-key"}});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  try{
    assert.equal((await (await fetch(base+"/api/health")).json()).maintenance,false);
    writeFileSync(maintenanceFile,"");
    const health=await (await fetch(base+"/api/health")).json();
    assert.equal(health.maintenance,true);assert.equal(health.idle,true);
    assert.equal((await fetch(base+"/api/conversations",{method:"POST",headers,body:"{}"})).status,503);
    assert.equal((await fetch(base+"/api/library",{method:"POST",headers,body:JSON.stringify({action:"addFact",args:{fact:"Should not persist"}})})).status,503);
    assert.equal((await fetch(base+"/api/status",{headers})).status,200);
    assert.equal(store.conversations().length,0);
    unlinkSync(maintenanceFile);
    assert.equal((await fetch(base+"/api/conversations",{method:"POST",headers,body:"{}"})).status,201);
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("maintenance waits for an admitted reply to finish and rejects later writes",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-drain-")),store=openStore(join(root,"db.sqlite3"));
  const maintenanceFile=join(root,"maintenance"),key="0123456789abcdef0123456789abcdef",chat=store.newConversation();
  let entered,release;
  const started=new Promise(resolve=>entered=resolve),finish=new Promise(resolve=>release=resolve);
  const server=makeServer({store,key,maintenanceFile,config:{provider:"nvidia",model:"test",key:"synthetic-test-key"},generate:async()=>{entered();await finish;return "Finished";}});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  let pending;
  try{
    pending=fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:chat.id,text:"Hello"})}).then(r=>r.text());
    // Reject immediately if the request finishes before entering generation.
    await Promise.race([started,pending.then(()=>{throw new Error("Chat ended before entering the mock generator");})]);
    writeFileSync(maintenanceFile,"");
    assert.equal((await (await fetch(base+"/api/health")).json()).idle,false);
    assert.equal((await fetch(base+"/api/conversations",{method:"POST",headers,body:"{}"})).status,503);
    release();await pending;
    assert.equal((await (await fetch(base+"/api/health")).json()).idle,true);
    assert.equal(store.messages(chat.id).at(-1).content,"Finished");
  }finally{release();if(pending)await pending.catch(()=>{});await new Promise(resolve=>server.close(resolve));store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("host update control only accepts fixed actions and tracks committed host results",()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-updates-"));
  try{
    const control=updateControl(root);
    assert.equal(control.get().host,null);
    assert.throws(()=>control.queue("check"),/not connected/);
    control.publish("current","a".repeat(40),"a".repeat(40));
    assert.throws(()=>control.queue("shell"),/Invalid update action/);
    assert.deepEqual(control.queue("check"),{queued:"check"});
    assert.throws(()=>control.queue("install"),/already queued/);
    assert.equal(control.take(),"check");assert.equal(control.take(),null);
    control.publish("available","a".repeat(40),"b".repeat(40));
    control.queue("install");assert.equal(control.take(),"install");
    control.publish("updated","b".repeat(40),"b".repeat(40));
    assert.equal(control.get().host.history[0].phase,"updated");
    assert.ok(control.get().host.lastBackup);
    assert.equal(control.get().pending,null);
  }finally{rmSync(root,{recursive:true,force:true});}
});

test("NAS provider selection persists, keeps keys write-only and budgets real requests",()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-providers-")),store=openStore(join(root,"db.sqlite3"));
  const file=join(root,"settings.json"),env={NVIDIA_API_KEY:"synthetic-nvidia-secret"};
  let time=100000000;
  try{
    const models=providerSettings({env,file,db:store.db,now:()=>time});
    assert.equal(models.active().provider,"nvidia");
    assert.throws(()=>models.save({provider:"openrouter",model:"paid/model",select:true}),/free route/);
    assert.throws(()=>models.save({provider:"gemini",select:true}),/Configure a key/);
    const next=models.save({provider:"openrouter",model:"openrouter/free",apiKey:"synthetic-router-secret",select:true,historyChars:16000});
    assert.doesNotMatch(JSON.stringify(next),/synthetic-/);
    const reopened=providerSettings({env,file,db:store.db,now:()=>time});
    assert.equal(reopened.active().provider,"openrouter");
    assert.equal(reopened.active().key,"synthetic-router-secret");
    assert.equal(reopened.active().historyChars,16000);
    for(let i=0;i<14;i++)reopened.reserve("openrouter");
    assert.equal(reopened.available("openrouter",2),false);
    assert.equal(reopened.available("openrouter",1),true);
    reopened.reserve("openrouter");
    assert.throws(()=>reopened.reserve("openrouter"),/budget reached/);
    time+=61000;
    assert.equal(reopened.available("openrouter"),true);
    reopened.cooldown("openrouter");assert.equal(models.available("openrouter"),false);time+=300001;assert.equal(reopened.available("openrouter"),true);
    assert.equal(boundedHistory([{role:"user",content:"old"},{role:"assistant",content:"past"},{role:"user",content:"latest"}],6).at(-1).content,"latest");
    reopened.save({provider:"openrouter",clearKey:true});
    assert.throws(()=>reopened.active(),/Configure/);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});
test("NAS cloud settings API is authenticated, selects the next turn and records provider model metadata",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-model-api-")),store=openStore(join(root,"db.sqlite3"));
  const key="01234567890123456789012345678901",headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const models=providerSettings({env:{NVIDIA_API_KEY:"synthetic-nvidia-secret",OPENROUTER_API_KEY:"synthetic-router-secret"},db:store.db});
  const server=makeServer({store,key,models,generate:async({config,onModel,onDelta})=>{
    assert.equal(config.provider,"openrouter");onModel("actual/free-model");onDelta("Hi");return "Hi";
  }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  try{
    assert.equal((await fetch(base+"/api/models")).status,401);
    const response=await fetch(base+"/api/models",{method:"PUT",headers,body:JSON.stringify({provider:"openrouter",select:true})});
    assert.equal(response.status,200);assert.doesNotMatch(await response.text(),/synthetic-/);
    const c=store.newConversation();
    const r=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Hello"})});
    assert.match(await r.text(),/event: done/);
    const {timing,...inference}=store.messages(c.id).at(-1).inference;
    assert.deepEqual(inference,{provider:"openrouter",requestedModel:"openrouter/free",actualModel:"actual/free-model",outcome:"completed",requestTimeoutMs:120000,memoryEngine:"sqlite"});
    assert.equal(timing.modelCalls,1);assert.ok(timing.totalMs>=0);assert.equal(timing.stages.at(-1).stage,"answer");
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("NAS research rejects non-public destinations and retains source identities",async()=>{
  for(const ip of ["127.0.0.1","192.168.1.2","100.82.48.82","169.254.169.254","10.0.0.1","::1","224.1.2.3"])assert.equal(publicIPv4(ip),false);
  assert.equal(publicIPv4("8.8.8.8"),true);
  assert.equal(webURL("http://localhost:3847"),null);
  assert.equal(webURL("https://user:password@example.com"),null);
  assert.equal(searchResults({results:[{url:"https://example.com",title:"A"},{url:"https://example.com",title:"duplicate"},{url:"javascript:alert(1)"}]}).length,1);
  const result=await readWeb("https://example.com",async()=>({body:"<title>Test</title><script>secret</script><p>Evidence</p>",type:"text/html"}));
  assert.match(result.content,/Evidence/);assert.doesNotMatch(result.content,/secret/);
  await assert.rejects(readWeb("http://127.0.0.1"),/Non-public/);
});
test("model-led NAS research uses bounded public evidence and skips private chat",async()=>{
  let calls=0;const events=[],history=[{role:"user",content:"What is the latest public test release?"}];
  const search=async()=>{calls++;return [{url:"https://example.com/",title:"Release",content:"Preview",kind:"preview",publishedDate:"2026-11-24"}];};
  const read=async()=>({url:"https://example.com/",title:"Release notes",content:"Actual release",kind:"page",publishedDate:null});
  const skipped=await researchTurn({mode:"simple",history,generate:async()=>JSON.stringify({action:"none"}),canRequest:()=>true,search});
  assert.equal(calls,0);assert.equal(skipped.sources.length,0);
  let step=0;
  const found=await researchTurn({mode:"strict",history,generate:async()=>JSON.stringify(++step===1?{action:"search",query:"public release"}:{action:"none",readIndices:[1]}),canRequest:()=>true,search,read,activity:e=>events.push(e)});
  assert.equal(calls,1);assert.equal(found.sources.length,1);assert.equal(found.sources[0].kind,"page");assert.equal(found.sources[0].publishedDate,"2026-11-24");assert.equal(events.length,2);
});

test("NAS research respects opt-in, does not expose assistant memories to planner, and stops on provider quota",async()=>{
  const history=[{role:"assistant",content:"private assistant recall"},{role:"user",content:"Public topic"}];
  const never=async()=>{throw Error("Unexpected request");};
  assert.deepEqual(await researchTurn({mode:"off",history,generate:never,canRequest:()=>true,search:never}),{sources:[],note:""});
  await researchTurn({mode:"simple",history,generate:async request=>{
    assert.doesNotMatch(request.history[0].content,/private assistant recall/);
    return JSON.stringify({action:"none"});
  },canRequest:()=>true,search:never});
  await assert.rejects(researchTurn({mode:"strict",history,generate:async()=>{throw Object.assign(Error("quota"),{upstreamStatus:429});},canRequest:()=>true,search:never}),/quota/);
});
test("NAS research API persists opt-in and actual source activity",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-research-api-")),store=openStore(join(root,"db.sqlite3"));
  const key="01234567890123456789012345678901",headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const source={url:"https://example.com/",title:"Public source",content:"Public evidence",kind:"preview",publishedDate:null};
  const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"synthetic-test-key"},
    search:async()=>[source],generate:async({system,onDelta})=>{
      if(system.startsWith("You are a read-only research planner"))return JSON.stringify({action:"search",query:"public example"});
      assert.match(system,/Public evidence/);onDelta("Public evidence [1]");return "Public evidence [1]";
    }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port;
  try{
    assert.equal((await fetch(base+"/api/research")).status,401);
    assert.equal((await (await fetch(base+"/api/research",{headers})).json()).mode,"off");
    assert.equal((await fetch(base+"/api/research",{method:"PUT",headers,body:JSON.stringify({mode:"simple"})})).status,200);
    const c=store.newConversation();
    const r=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Find public example"})});
    assert.match(await r.text(),/event: done/);
    assert.equal(store.messages(c.id).at(-1).inference.sources[0].url,source.url);
    assert.ok(nasActivity(store.learning.diagnostics(c.id)).some(e=>e.kind==="search"&&e.title==="Web search"));
    assert.equal(researchSettings(store.db).get(),"simple");
    assert.equal(store.db.prepare("SELECT count(*) AS n FROM nas_provider_requests").get().n,2);
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("NAS planner receives live calendar grounding and general source selection guidance",async()=>{
  const requests=[];
  const history=[{role:"user",content:"What is the latest public release?"}];
  await researchTurn({mode:"strict",history,now:new Date("2031-02-03T00:00:00Z"),
    canRequest:()=>true,generate:async request=>{
      requests.push(request);
      return JSON.stringify(requests.length===1?{action:"search",query:"public release 2031",recent:true}:{action:"none",readIndices:[]});
    },search:async(query,recent)=>{
      assert.equal(query,"public release 2031");assert.equal(recent,true);
      return [{url:"https://example.com/",title:"Official changelog",content:"Release",kind:"preview",publishedDate:null}];
    }});
  assert.equal(requests.length,2);
  for(const request of requests){
    assert.match(request.system,/LIVE UTC DATE: 2031-02-03/);
    assert.match(request.system,/Do not constrain a current search to past years/);
    assert.match(request.system,/Read those before general marketing pages/);
  }
});

test("Lab replays normal chat with isolated history, live recall and no persisted learning",async()=>{
  const store=openStore(":memory:"),key="a".repeat(64),calls=[];
  store.learning.setSettings({user:true,character:false});
  store.addMemory("My favorite food is Schnitzel.");
  const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"provider-test-key"},
    generate:async({history,system,onDelta})=>{
      calls.push({history,system});onDelta("Meow!");return "Meow!";
    }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const post=async(path,body={})=>{
    const response=await fetch("http://127.0.0.1:"+server.address().port+"/api/"+path,{
      method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body)});
    const text=await response.text();assert.equal(response.ok,true,text);return text;
  };
  try{
    const create=async()=>JSON.parse(await post("brain-lab/chat")).id;
    const chat=async(conversationId,text)=>post("chat",{conversationId,text,streamNative:true});
    const id=await create(),prompt="My favorite food is Schnitzel.";
    const result=await chat(id,prompt);
    assert.match(result,/event: done/);
    const report=JSON.parse(result.split("event: lab-report\ndata: ")[1].split("\n")[0]);
    assert.ok(report.memoryAttempts.some(a=>a.role==="user"&&a.blocked));
    assert.ok(report.requests.length);assert.doesNotMatch(result,/provider-test-key/);
    await chat(id,"What was it?");
    assert.equal(calls.at(-1).history.filter(m=>m.role==="user").length,2);
    const next=await create();assert.notEqual(id,next);
    await chat(next,prompt);
    assert.equal(calls.at(-1).history.filter(m=>m.role==="user").length,1);
    assert.equal(store.conversations().length,0);
    assert.equal(store.learning.getStatus().queued,0);
    assert.equal(store.listMemories().length,1);
    const ordinary=await chat(store.newConversation().id,prompt);
    assert.doesNotMatch(ordinary,/event: lab-/);
    assert.equal(store.learning.getStatus().queued,1);
    assert.deepEqual(calls.at(-1).history.map(m=>m.content),calls.at(-2).history.map(m=>m.content));
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});

test("Lab checks owner capture and validates private draft without retaining either",async()=>{
  const {labSession}=await import("../brain-lab.mjs");
  const {markFoundationChat}=await import("../foundation.mjs");
  const {createDungeonProposals}=await import("../dungeon-proposals.mjs");
  const {createHindsight}=await import("../hindsight.mjs");
  const owner=openStore(":memory:"),lab=labSession(owner);
  try{
    const {id}=lab.create(),session=lab.find(id);
    markFoundationChat(session.db,id);
    const user=session.append(id,"user","I love metal");
    const h=createHindsight({db:owner.db,namespace:"local",foundationOwnerCapture:true,client:{health:async()=>({status:"healthy",database:"connected"})}});
    await h.save({mode:"hindsight",capture:true,dreams:false,dailyBatches:1,dailyDreams:1});
    assert.equal(h.enqueue(user,id,true,undefined,session.db),true);
    assert.equal(h.enqueue(user,id,false,undefined,session.db),false);
    assert.equal(owner.db.prepare("SELECT count(*) n FROM nas_hindsight_local_queue").get().n,0);
    const proposals=createDungeonProposals({db:owner.db});
    const result=proposals.stage(id,[{title:"Music",reason:"Requested",markdown:"I love metal."}],{previewDb:session.db});
    assert.equal(result.proposals.length,1);
    assert.equal(proposals.list().items.length,0);
    assert.equal(owner.conversations().length,0);
  }finally{lab.close();owner.db.close();}
});

test("Lab library round trip, validation, serial order, stop and per-test history",async()=>{
  const {pack,parsePack,runQueue}=await import("../../src/web/brain-prompts.ts");
  const tests=[{name:"First",turns:["A","B"]},{name:"Next",turns:["C"]}];
  assert.deepEqual(parsePack(JSON.stringify(pack(tests))),tests);
  assert.throws(()=>parsePack(JSON.stringify(pack([tests[0],tests[0]]))));
  assert.throws(()=>parsePack(JSON.stringify(pack([{name:"Bad",turns:[" "]}]))));
  const log=[];let count=0,active=false;
  await runQueue(tests,()=>false,async()=>String(++count),async(id,test,i,last)=>{
    assert.equal(active,false);active=true;await Promise.resolve();
    log.push([id,test.turns[i],last]);active=false;return "reply";
  });
  assert.deepEqual(log,[["1","A",null],["1","B","reply"],["2","C",null]]);
  await runQueue(tests,()=>true,()=>assert.fail(),()=>assert.fail());
});

test("NAS knowledge preserves approved scenes and separates cloud permission and public cache",async()=>{
  const {createKnowledge,notionChunks}=await import("../knowledge.mjs");
  const {planKnowledge}=await import("../knowledge-plan.mjs");
  const {joinNotionChunks}=await import("../../src/notion-reading.ts");
  const root=mkdtempSync(join(tmpdir(),"mikan-knowledge-")),store=openStore(join(root,"db.sqlite3"));
  const chapter="11111111-1111-1111-1111-111111111111",scene="22222222-2222-2222-2222-222222222222";
  const rich=text=>[{plain_text:text}];
  const page=(id,title,properties={})=>({object:"page",id,properties:{Name:{type:"title",title:rich(title)},...properties}});
  const ch=page(chapter,"Chapter 1",{Scenes:{type:"relation",relation:[{id:scene}]}}),sc=page(scene,"1.1 Arrival");
  let fail=false,reads=0,clock=1700000000000;
  const lib=createKnowledge({db:store.db,file:join(root,"secret"),now:()=>clock,read:async url=>{reads++;return {url,title:"Public docs",kind:"page",content:"Original public documentation",publishedDate:null};},
    apiFactory:()=>({request:async path=>{if(path==="users/me")return {};if(fail)throw Error("offline");return path.endsWith(chapter)?ch:sc;},list:async path=>path==="search"?[ch,sc]:path.includes(scene)?[{type:"heading_1",heading_1:{rich_text:rich("Approved manuscript prose")}},{type:"paragraph",paragraph:{rich_text:rich("A lantern stood beside the window.")}}]:[{type:"heading_1",heading_1:{rich_text:rich("Planning notes")}},{type:"paragraph",paragraph:{rich_text:rich("Do not substitute this.")}}]})});
  try{
    assert.equal(joinNotionChunks(notionChunks("ü😀".repeat(2500))),"ü😀".repeat(2500));
    const status=await lib.connect("synthetic-notion-secret-only");
    assert.equal(status.connected,true);assert.equal(status.allowNotionCloud,false);assert.ok(!JSON.stringify(status).includes("synthetic-notion-secret-only"));
    lib.settings({allPages:true});lib.sync();for(let i=0;i<100&&lib.isRunning();i++)await new Promise(r=>setTimeout(r,5));
    assert.equal(lib.status().job.state,"finished");assert.equal(lib.status().pages.length,2);
    assert.equal(lib.candidates("Chapter 1",[]).length,0);
    assert.equal(lib.localWriting(),undefined);
    lib.settings({allowNotionLocal:true});
    const writing=lib.localWriting();
    const page=writing.candidates("Chapter 1").find(p=>p.id===chapter);
    assert.match((await writing.load(page,"manuscript","Chapter 1")).content,/A lantern stood beside the window/);
    assert.equal(lib.candidates("Chapter 1",[]).length,0);
    lib.settings({allowNotionLocal:false});
    await assert.rejects(writing.load(page,"full","Chapter 1"),/disabled/);
    lib.settings({allowNotionCloud:true});
    const candidates=lib.candidates("Chapter 1",[]);assert.ok(candidates.some(p=>p.id===chapter));
    const result=await lib.load(candidates.find(p=>p.id===chapter),"manuscript","Chapter 1","nvidia");
    assert.match(result.content,/A lantern stood beside the window/);assert.doesNotMatch(result.content,/Do not substitute this/);assert.match(result.coverage,/complete approved manuscript/);
    const planned=await planKnowledge({knowledge:lib,question:"Read chapter",history:[],previous:[],provider:"nvidia",canRequest:()=>true,generate:async()=>JSON.stringify({action:"knowledge",ids:[chapter],scope:"manuscript"})});
    assert.equal(planned.sources.length,1);assert.equal(planned.local,true);
    fail=true;lib.sync();for(let i=0;i<100&&lib.isRunning();i++)await new Promise(r=>setTimeout(r,5));assert.equal(lib.status().job.state,"failed");assert.equal(lib.status().pages.length,2);
    await lib.cachedRead("https://example.com/");const cached=await lib.cachedRead("https://example.com/");assert.equal(cached.fromCache,true);assert.equal(reads,1);
    clock+=3600001;await lib.cachedRead("https://example.com/",{recent:true});assert.equal(reads,2);
    lib.remove("notion",scene);await assert.rejects(lib.load(candidates.find(p=>p.id===chapter),"manuscript","Chapter 1","nvidia"),/offline|Linked scenes are missing/);
    lib.disconnect();assert.equal(lib.status().pages.length,0);assert.equal(lib.status().webPages.length,1);assert.equal(store.listMemories().length,0);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("NAS knowledge turns use cached manuscript without public search or memory extraction",async()=>{
  const {createKnowledge}=await import("../knowledge.mjs");
  const root=mkdtempSync(join(tmpdir(),"mikan-knowledge-http-")),store=openStore(join(root,"db.sqlite3"));
  const key="01234567890123456789012345678901",headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const lib=createKnowledge({db:store.db,read:async()=>{throw Error("Unexpected network read");}});
  const id="11111111-1111-1111-1111-111111111111";
  store.db.prepare("INSERT INTO notion_pages(id,title,url,last_edited,synced_at) VALUES(?,?,?,?,?)").run(id,"Chapter 1","https://www.notion.so/"+id.replaceAll("-",""),"",1700000000);
  const sceneProse=["A lantern stood beside the window.","Rain fell against the roof.","The door opened into a quiet hall.","A candle burned on the table."];
  for(const [index,prose] of sceneProse.entries()){
    const sceneId="22222222-2222-2222-2222-"+String(index+1).padStart(12,"0"),title="1."+(index+1)+" Scene";
    store.db.prepare("INSERT INTO notion_pages(id,title,url,last_edited,synced_at) VALUES(?,?,?,?,?)").run(sceneId,title,"https://www.notion.so/"+sceneId.replaceAll("-",""),"",1700000000);
    const content="# Approved manuscript prose\n\n"+prose;
    const chunk=store.db.prepare("INSERT INTO notion_chunks(page_id,title,content) VALUES(?,?,?)").run(sceneId,title,content);
    store.db.prepare("INSERT INTO notion_fts(rowid,title,content) VALUES(?,?,?)").run(chunk.lastInsertRowid,title,content);
    store.db.prepare("INSERT INTO notion_page_relations(page_id,property,target_id,position) VALUES(?,?,?,?)").run(id,"Scenes",sceneId,index);
  }
  lib.settings({allowNotionCloud:true});
  let publicCalls=0,modelCalls=0,rejectNext=false;
  const server=makeServer({store,key,knowledge:lib,config:{provider:"nvidia",model:"test",key:"synthetic-test-key"},search:async()=>{publicCalls++;throw Error("No public search permitted");},
    generate:async({system,onDelta,history})=>{
      modelCalls++;
      if(system.startsWith("You are a read-only LOCAL reference-library planner"))return JSON.stringify({action:"knowledge",ids:[id],scope:"manuscript"});
      for(const prose of sceneProse)assert.ok(system.includes(prose));
      assert.equal(history.length,1);assert.equal(history[0].role,"user");
      const answer=rejectNext?(rejectNext=false,'The narrator says "The black dragon flew over the castle."'):"The chapter begins with a lantern [1].";
      onDelta(answer);return answer;
    }});
  await new Promise(r=>server.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+server.address().port;
  try{
    assert.equal((await fetch(base+"/api/knowledge")).status,401);
    assert.equal((await fetch(base+"/api/knowledge/document?kind=notion&id="+id)).status,401);
    assert.equal((await (await fetch(base+"/api/knowledge",{headers})).json()).pages.length,5);
    const c=store.newConversation();
    const r=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Read the complete first chapter of Adikameg and tell me what you think"})});assert.match(await r.text(),/event: done/);
    const saved=store.messages(c.id).at(-1);assert.ok(saved.inference.sources?.length,saved.content);assert.equal(saved.inference.sources[0].kind,"notion");assert.match(saved.inference.sources[0].coverage,/4 scenes/);assert.ok(!JSON.stringify(saved.inference).includes("A lantern stood beside the window"));
    assert.equal(publicCalls,0);assert.equal(modelCalls,1);assert.equal(saved.inference.timing.modelCalls,1);
    assert.ok(store.learning.diagnostics(c.id).filter(e=>e.kind==="recall").every(e=>e.payload.lines.length===0));
    // Repeated explicit request uses the same desktop selector, not LLM routing.
    const repeat=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Read the complete first chapter of Adikameg and give me your opinion on the writing, pacing, atmosphere and characters. Discuss all four scenes, but paraphrase everything. Do not use any direct quotations."})});
    assert.match(await repeat.text(),/event: done/);
    assert.ok(store.messages(c.id).at(-1).inference.sources?.length,store.messages(c.id).at(-1).content);
    assert.equal(store.messages(c.id).at(-1).inference.sources[0].id,id);
    assert.equal(modelCalls,2);
    rejectNext=true;
    const repair=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Review chapter 1 of my book once more."})});
    const repaired=await repair.text();assert.doesNotMatch(repaired,/black dragon/);
    assert.match(store.messages(c.id).at(-1).content,/lantern/);
    assert.equal(store.messages(c.id).at(-1).inference.timing.modelCalls,2);
    assert.equal(modelCalls,4);
    const load=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Read chapter 1 of my book again"})});
    assert.match(await load.text(),/event: done/);
    assert.match(store.messages(c.id).at(-1).content,/reloaded/);
    assert.equal(modelCalls,4);
    const missing=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Read chapter 7 of my book"})});
    assert.match(await missing.text(),/event: done/);
    assert.doesNotMatch(store.messages(c.id).at(-1).content,/lantern/);
    assert.equal(modelCalls,4);
    assert.ok(store.learning.diagnostics(c.id).some(e=>e.kind==="skipped"&&e.payload.reason.includes("reference knowledge")));
    assert.equal(store.listMemories().length,0);
  }finally{await new Promise(r=>server.close(r));store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("NAS strict public research uses shared evidence guard and never streams rejected claims",async()=>{
  const {executeNasTurn}=await import("../turn.mjs");
  const root=mkdtempSync(join(tmpdir(),"mikan-strict-grounding-")),store=openStore(join(root,"db.sqlite3"));
  try{
    const chat=store.newConversation(),question="What is the release year of the studio album Winterglass?";
    store.append(chat.id,"user",question);
    const source={title:"Winterglass studio album release",url:"https://example.org/release",content:"The studio album Winterglass was released in 2023.",kind:"page",publishedDate:"2023-01-01"};
    let reserved=0;const chunks=[],events=[];
    const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:16000},mode:"strict",
      reserve:()=>reserved++,canRequest:()=>true,search:async()=>[source],read:async()=>source,
      requestModel:async({system,onDelta})=>{
        if(system.startsWith("You are a read-only research planner"))return JSON.stringify(reserved===1?{action:"search",query:"Winterglass studio album"}:{action:"none"});
        assert.match(system,/PERSONAL DETAIL ACCURACY/);assert.match(system,/America\/Detroit/);
        assert.match(system,/Winterglass was released in 2023/);
        const answer='The studio album "Winterglass" was released in 2023. [1]\nThey released an album titled "Invented Album" in 2028. [1]';
        onDelta(answer);return answer;
      },onDelta:part=>chunks.push(part),activity:e=>events.push(e)});
    assert.equal(reserved,3);assert.match(result.answer,/2023/);assert.doesNotMatch(result.answer,/Invented Album|2028/);
    assert.equal(chunks.join(""),result.answer);
    assert.ok(events.some(e=>e.title==="Research evidence audit"&&e.detail.includes("rejected 1")));
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("NAS uses shared deterministic memory selection and imported session continuity",()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-parity-memory-")),store=openStore(join(root,"db.sqlite3"));
  try{
    store.library.execute("importFacts",{items:[{fact:"The user currently lives in Bay City, Michigan.",category:"profile",tags:["location"],pinned:false},{fact:"The user likes black metal.",category:"preferences",tags:["music"],pinned:true}]});
    assert.match(store.library.context("What is happening near me?",null).text,/Bay City/);
    assert.equal(store.library.context("Hello",null).ids.length,0);
    const old=store.newConversation(),current=store.newConversation();
    store.db.prepare("INSERT INTO session_summaries(conversation_id,summary,last_message_rowid) VALUES(?,?,?)").run(old.id,'- Beholder NAS configuration [user said: "Beholder uses a Synology NAS"]',1);
    assert.match(store.library.context("Continue configuring Beholder",current.id).text,/EARLIER RELATED SESSION/);
    store.library.execute("deleteSummary",{id:old.id});
    assert.doesNotMatch(store.library.context("Continue configuring Beholder",current.id).text,/Synology NAS/);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});
test("session summary opt-in uses original evidence-checked merge and persists watermark",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-parity-session-")),store=openStore(join(root,"db.sqlite3"));
  try{
    const chat=store.newConversation();
    for(let i=0;i<6;i++){store.append(chat.id,"user","I am working on the Beholder project number "+i);store.append(chat.id,"assistant","Understood");}
    let calls=0;
    const generate=async()=>{calls++;return JSON.stringify({notes:[{note:"Beholder project",evidence:"I am working on the Beholder project number 0"},{note:"Invented detail",evidence:"I made a spaceship"}]});};
    const config={provider:"nvidia",model:"test"};
    await store.learning.processNext(generate,config);assert.equal(calls,0);
    store.learning.setSettings({user:false,character:false,sessions:true});
    await store.learning.processNext(generate,config);assert.equal(calls,1);
    const summaries=store.library.execute("snapshot",{}).sessionSummaries;
    assert.match(summaries[0].summary,/Beholder project/);assert.doesNotMatch(summaries[0].summary,/Invented detail/);
    await store.learning.processNext(generate,config);assert.equal(calls,1);
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("structured NVIDIA evidence uses tool arguments and reports reasoning budget without exposing reasoning",async()=>{
 const usage=[],chunks=[];
 const tool={type:"function",function:{name:"submit_source_evidence",parameters:{type:"object"}}};
 const args='{"passages":[],"suggestions":[]}';
 const config={provider:"nvidia",model:"test",key:"synthetic-test-key"};
 const answer=await generateReply({config,system:"Evidence",history:[{role:"user",content:"Test"}],structuredTool:tool,onDelta:t=>chunks.push(t),onUsage:v=>usage.push(v),fetchImpl:async(_url,options)=>{
   const body=JSON.parse(options.body);assert.equal(body.stream,false);assert.equal(body.tool_choice,"required");assert.equal(body.max_tokens,4096);
   return Response.json({choices:[{finish_reason:"tool_calls",message:{reasoning_content:"private reasoning",tool_calls:[{function:{name:"submit_source_evidence",arguments:args}}]}}],usage:{completion_tokens:900,completion_tokens_details:{reasoning_tokens:800}}});
 }});
 assert.equal(answer,args);assert.deepEqual(chunks,[]);assert.equal(usage[0].reasoningTokens,800);assert.equal(usage[0].finishReason,"tool_calls");
 assert.doesNotMatch(JSON.stringify(usage),/private reasoning/);
 await assert.rejects(generateReply({config,system:"Test",history:[],structuredTool:tool,fetchImpl:async()=>Response.json({choices:[{finish_reason:"length",message:{content:""}}]})}),e=>e.code==="output-limit");
});
test("ordinary chat bypasses unrelated enabled knowledge catalogue and does not duplicate latest user message",async()=>{
 const {executeNasTurn}=await import("../turn.mjs");
 const root=mkdtempSync(join(tmpdir(),"mikan-route-")),store=openStore(join(root,"db.sqlite3"));
 try{
   const chat=store.newConversation(),question="I'm bored. Entertain me.";store.append(chat.id,"user",question);
   const knowledge={enabled:()=>true,notionPages:()=>[],candidates:()=>[{id:"doc",title:"Architecture Notes",kind:"notion"}]};
   let calls=0;
   const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:16000},mode:"strict",knowledge,reserve:()=>calls++,canRequest:()=>true,search:async()=>{throw Error("unexpected web");},requestModel:async({system,history,onDelta})=>{
     if(system.startsWith("You are a read-only research planner"))return '{"action":"none"}';
     assert.equal(history.length,1);assert.doesNotMatch(system,/Earlier owner message 1: I'm bored/);
     onDelta("Let's invent a ridiculous story.");return "Let's invent a ridiculous story.";
   }});
   assert.equal(calls,2);assert.match(result.answer,/story/);
 }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("structured public planner preserves discovery task and quoted constraints",async()=>{
 const history=[{role:"user",content:"Recommend three horror anime with fewer than six episodes."},{role:"user",content:"Only ones that were released after 2010, please."}];
 const task={kind:"discover",requirements:[{quote:"fewer than six episodes",relation:"lt",limit:6,unit:"episodes"},{quote:"after 2010",relation:"gt",limit:2010,unit:"release year"}],roles:[],exclude:[]};
 const events=[];
 const result=await researchTurn({mode:"strict",history,canRequest:()=>true,generate:async args=>{
   assert.equal(args.structuredTool.function.name,"plan_public_research");assert.equal(args.maxTokens,2048);
   return JSON.stringify({action:"search",intent:"refine",query:"short horror anime",task,readIndices:[]});
 },search:async()=>[],activity:e=>events.push(e)});
 assert.equal(result.task.kind,"discover");assert.equal(result.task.requirements.length,2);assert.match(result.constraintQuestion,/fewer than six episodes/);
 assert.ok(events.some(e=>e.title==="Research task"));
});

test("followup retains previously validated task constraints even when planner omits the old limit",async()=>{
 const old={kind:"discover",requirements:[{quote:"fewer than six episodes",relation:"lt",limit:6,unit:"episodes"}],roles:[],exclude:[]};
 const history=[{role:"user",content:"Recommend horror anime with fewer than six episodes."},{role:"user",content:"Only ones released after 2010."}];
 const result=await researchTurn({mode:"strict",history,activeTask:old,canRequest:()=>true,generate:async()=>JSON.stringify({action:"search",intent:"refine",query:"short horror anime",task:{kind:"discover",requirements:[{quote:"after 2010",relation:"gt",limit:2010,unit:"release year"}],roles:[],exclude:[]}}),search:async()=>[]});
 assert.equal(result.task.requirements.length,2);
 assert.equal(result.task.requirements[0].unit,"episodes");
});

test("channel requests require upgraded host and reject arbitrary image tags",()=>{
 const root=mkdtempSync(join(tmpdir(),"mikan-channel-"));
 try{
  const control=updateControl(root);control.publish("current","a".repeat(40),"a".repeat(40));
  assert.throws(()=>control.queue("switch-preview"),/host scripts/);
  control.publish("current","a".repeat(40),"a".repeat(40),"stable");
  assert.throws(()=>control.queue("switch-ghcr.io/other/image"),/Invalid update action/);
  assert.deepEqual(control.queue("switch-preview"),{queued:"switch-preview"});
  assert.equal(control.take(),"switch-preview");
  control.publish("updated","b".repeat(40),"b".repeat(40),"preview");
  assert.equal(control.get().host.channel,"preview");
  assert.equal(control.get().host.history[0].channel,"preview");
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("native agent adapter preserves real tool calls and tool result messages",async()=>{
 const config={provider:"nvidia",model:"nvidia/nemotron-3-ultra-550b-a55b",key:"synthetic-test-key"};
 const call={id:"call_1",type:"function",function:{name:"search_web",arguments:'{"query":"Brian Fair Shadows Fall birth year"}'}};
 const agentTools=[{type:"function",function:{name:"search_web",parameters:{type:"object"}}}];
 const result=await generateReply({config,system:"test",agentTools,history:[{role:"user",content:"test"},{role:"assistant",content:null,tool_calls:[call]},{role:"tool",tool_call_id:"call_1",content:"test result"}],fetchImpl:async(_url,opts)=>{
   const body=JSON.parse(opts.body);assert.equal(body.stream,false);assert.equal(body.tool_choice,"auto");assert.equal(body.chat_template_kwargs.enable_thinking,false);assert.equal(body.messages.at(-1).tool_call_id,"call_1");assert.deepEqual(body.messages.at(-2).tool_calls,[call]);
   return Response.json({choices:[{finish_reason:"tool_calls",message:{content:null,tool_calls:[call]}}]});
 }});
 assert.deepEqual(result.toolCalls,[call]);
});
test("agent executes actual calls, preserves natural queries and prevents unapproved reads",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let round=0,reads=0;const queries=[],events=[];
 const call=(id,name,args)=>({id,type:"function",function:{name,arguments:JSON.stringify(args)}});
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"What is the latest official model?"}],canRequest:()=>true,activity:e=>events.push(e),
   search:async q=>{queries.push(q);return [{url:"https://example.org/release",title:"Example model release",content:"Example Model 4 officially released."}]},
   read:async()=>{reads++;return {url:"https://example.org/release",title:"Release",content:"Example Model 4 officially released."};},
   generate:async args=>{
     round++;
     if(round===1)return {content:"",toolCalls:[call("a","search_web",{query:"Example model official release"})]};
     assert.equal(args.history.at(-1).role,"tool");
     if(round===2)return {content:"",toolCalls:[call("b","read_webpage",{url:"http://127.0.0.1/private"})]};
     assert.match(args.history.at(-1).content,/explicitly supplied/);
     return {content:"Example Model 4 officially released [1].",toolCalls:[]};
   },compose:async()=>{throw Error("A completed answer must not be regenerated");}});
 assert.deepEqual(queries,["Example model official release"]);assert.equal(reads,0);assert.match(result.answer,/Example Model 4/);assert.equal(round,3);
});

test("agent obeys no-browse and refuses unverified latest answer after skipped lookup",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");
 const common={mode:"simple",canRequest:()=>true,search:async()=>{throw Error("unexpected search")},read:async()=>{throw Error("unexpected read")},generate:async()=>({content:"NO_PUBLIC_RESEARCH",toolCalls:[]})};
 assert.equal(await agentResearch({...common,history:[{role:"user",content:"Don't browse. What is the latest model?"}]}),null);
 const skipped=await agentResearch({...common,history:[{role:"user",content:"What is the latest model?"}]});
 assert.match(skipped.answer,/could not complete a public lookup/);
});

test("agent reserves a separate normal answer request instead of disabling tools mid-turn",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let calls=0,composed=0;const events=[];
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Recommend short horror anime."}],canRequest:slots=>calls+composed+(slots??1)<=3,activity:e=>events.push(e),
  search:async()=>[{url:"https://example.org/anime",title:"Lantern",content:"Lantern has four episodes."}],read:async()=>{throw Error("unexpected read");},
  generate:async args=>{calls++;assert.equal(args.agentToolChoice,"auto");assert.deepEqual(args.agentTools.map(t=>t.function.name),["search_web","read_webpage"]);return {content:"",toolCalls:[{id:"call"+calls,type:"function",function:{name:"search_web",arguments:JSON.stringify({query:"short horror anime "+calls})}}]};},
  compose:async args=>{composed++;assert.equal(args.agentTools,undefined);assert.equal(args.structuredTool,undefined);assert.equal(args.maxTokens,4096);assert.equal(args.agentEffort,"medium");assert.match(args.history[0].content,/Lantern has four episodes/);return "Lantern looks promising, with four episodes.";}}); 
 assert.equal(calls,2);assert.equal(composed,1);assert.match(result.answer,/Lantern looks promising/);assert.match(result.answer,/unverified/);assert.ok(events.some(e=>e.detail==="quota-reserve"));
});
test("agent strict synthesis retains earlier constraints and qualifies invalid citations without erasing prose",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let calls=0;
 const result=await agentResearch({mode:"strict",history:[{role:"user",content:"Find an anime under six episodes."},{role:"user",content:"Only after 2010."}],canRequest:()=>true,
 search:async()=>[{url:"https://example.org/anime",title:"Lantern",content:"Lantern has four episodes. It premiered in 2014."}],
 generate:async()=>++calls===1?{content:"",toolCalls:[{id:"1",type:"function",function:{name:"search_web",arguments:'{"query":"short anime after 2010"}'}}]}:{content:"RESEARCH_DONE",toolCalls:[]},
 compose:async args=>{assert.match(args.system,/check every material claim/);assert.match(args.history[0].content,/under six episodes/);assert.match(args.history[0].content,/Only after 2010/);return "Lantern has four episodes [1]. It premiered in 2014 [99].";}});
 assert.match(result.answer,/four episodes \[1\]/);assert.match(result.answer,/unverified reference/);assert.doesNotMatch(result.answer,/\[99\]/);
});
test("web extraction removes quoted template attributes and navigation without losing facts",async()=>{
 const result=await readWeb("https://example.org",async()=>({type:"text/html",body:"<html><head><title>Test</title></head><nav>menu links</nav><div data-mw='{\"template\":\"[[Hidden]] > broken markup <ref>\"}'><p>Lantern premiered in 2014 &amp; has 4 episodes.</p><p>Author&#x27;s name</p></div><footer>footer spam</footer></html>"}));
 assert.match(result.content,/Lantern premiered in 2014 & has 4 episodes/);
 assert.match(result.content,/Author's name/);assert.doesNotMatch(result.content,/template|Hidden|menu links|footer spam/);
});

test("native agent can finish an ordinary chat in one model call with no public tools executed",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let calls=0;
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"I'm bored. Entertain me."}],canRequest:()=>true,publicVoice:"Warm and playful",
 generate:async args=>{calls++;assert.equal(args.agentThinking,true);assert.match(args.system,/just answer/);assert.match(args.system,/Warm and playful/);return {content:"Let's invent a ridiculous story.",toolCalls:[]};},
 compose:async()=>{throw Error("unexpected synthesis")},search:async()=>{throw Error("unexpected search")}});
 assert.equal(calls,1);assert.equal(result.answer,"Let's invent a ridiculous story.");assert.deepEqual(result.researched.sources,[]);
});
test("native agent hands private-context requests to tool-free chat",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Remind me what we discussed."}],canRequest:()=>true,
 generate:async()=>({content:"NEED_PRIVATE_CONTEXT",toolCalls:[]}),compose:async()=>{throw Error("unexpected compose")}});
 assert.equal(result,null);
});
test("native search guard accepts numeric comparisons but still rejects private identities and markup",async()=>{
 const {validateAgentQuery}=await import("../agent-research.mjs");
 assert.equal(validateAgentQuery("horror anime <6 episodes after 2010").query,"horror anime fewer than 6 episodes after 2010");
 assert.equal(validateAgentQuery("horror anime >=2011 <6 episodes").query,"horror anime at least 2011 fewer than 6 episodes");
 assert.equal(validateAgentQuery("my wife's birthday").search,false);
 assert.equal(validateAgentQuery("anime <script>alert(1)</script>").search,false);
 assert.equal(validateAgentQuery("Rowan birthday",[{category:"family",fact:"The fictional spouse is Rowan."}]).search,false);
});
test("blocked searches do not silently become verified answers or consume the whole tool budget",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let calls=0;const events=[];
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Recommend short horror anime."}],canRequest:()=>true,diagnostics:true,activity:e=>events.push(e),
 generate:async()=>({content:"",toolCalls:[{id:"c"+(++calls),type:"function",function:{name:"search_web",arguments:'{"query":"my private address"}'}}]}),
 search:async()=>{throw Error("unexpected search")},compose:async args=>{assert.match(args.history[0].content,/No public lookup produced evidence/);return "I couldn't verify the titles online."; }});
 assert.equal(calls,2);assert.ok(events.some(e=>e.title==="Public query rejected"&&e.detail.includes("private context")));assert.match(result.answer,/No public sources were retrieved/);
});
test("native adapter explicitly enables thinking only for the experimental tool request",async()=>{
 const config={provider:"nvidia",model:"nvidia/nemotron-3-ultra-550b-a55b",key:"synthetic-test-key"};
 const result=await generateReply({config,system:"test",history:[{role:"user",content:"test"}],agentTools:[{type:"function",function:{name:"search_web",parameters:{type:"object"}}}],agentThinking:true,fetchImpl:async(_url,opts)=>{
 const body=JSON.parse(opts.body);assert.equal(body.chat_template_kwargs.enable_thinking,true);assert.equal(body.chat_template_kwargs.force_nonempty_content,undefined);
 return Response.json({choices:[{finish_reason:"stop",message:{content:"Natural answer",reasoning_content:"not returned"}}]});
 }});
 assert.deepEqual(result,{content:"Natural answer",toolCalls:[]});
});

test("year sequences are not telephone numbers, while ordinary contact details remain blocked",async()=>{
 const {validateAgentQuery}=await import("../agent-research.mjs");
 for(const q of ["latest officially released Qwen model 2024 2025","horror anime 2011 2012 2013 2024 episodes","horror anime 2010-2020"]){
   assert.equal(validateAgentQuery(q).search,true,q);
 }
 for(const q of ["555 123 4567","search +1 (989) 555-0123","contact 2024 2025","person example@example.org","search https://example.org/private"]){
   assert.equal(validateAgentQuery(q).search,false,q);
 }
});
test("medium effort uses the documented Ultra template without changing legacy requests",async()=>{
 const config={provider:"nvidia",model:"nvidia/nemotron-3-ultra-550b-a55b",key:"synthetic-test-key"};
 const bodyList=[];let usage;
 const result=await generateReply({config,system:"test",history:[{role:"user",content:"test"}],agentTools:[{type:"function",function:{name:"search_web",parameters:{type:"object"}}}],agentEffort:"medium",onUsage:v=>usage=v,fetchImpl:async(_url,opts)=>{
   bodyList.push(JSON.parse(opts.body));return Response.json({choices:[{finish_reason:"stop",message:{content:"Natural answer"}}]});
 }});
 assert.equal(result.content,"Natural answer");assert.deepEqual(bodyList[0].chat_template_kwargs,{enable_thinking:true,medium_effort:true});assert.equal(usage.reasoningEffort,"medium");
});
test("native fallback rejects length-truncated streaming prose and reports the partial output",async()=>{
 const config={provider:"nvidia",model:"nvidia/nemotron-3-ultra-550b-a55b",key:"synthetic-test-key"};
 const fetchImpl=async(_url,opts)=>{
   assert.deepEqual(JSON.parse(opts.body).chat_template_kwargs,{enable_thinking:false,force_nonempty_content:true});
   return new Response('data: {"choices":[{"delta":{"content":"Partial reply"},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n');
 };
 await assert.rejects(()=>generateReply({config,system:"test",history:[{role:"user",content:"test"}],agentEffort:"none",rejectTruncated:true,fetchImpl}),e=>e.code==="output-limit"&&e.partial==="Partial reply");
});
test("native agent recovers a truncated final answer once without repeating research",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let rounds=0,searches=0;const attempts=[],events=[];
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Find a short horror anime."}],canRequest:()=>true,activity:e=>events.push(e),
 search:async()=>{searches++;return [{url:"https://example.org/anime",title:"Lantern",content:"Lantern has four episodes."}];},
 generate:async args=>{assert.equal(args.agentEffort,"medium");assert.equal(args.maxTokens,4096);return ++rounds===1?{content:"",toolCalls:[{id:"1",type:"function",function:{name:"search_web",arguments:'{"query":"short horror anime"}'}}]}:{content:"RESEARCH_DONE",toolCalls:[]};},
 compose:async args=>{attempts.push(args);assert.equal(args.rejectTruncated,true);if(attempts.length===1)throw Object.assign(Error("output-limit"),{code:"output-limit",partial:"Lantern has"});return "Lantern has four episodes [1].";}});
 assert.equal(searches,1);assert.equal(attempts.length,2);assert.equal(attempts[0].agentEffort,"medium");assert.equal(attempts[1].agentEffort,"none");assert.equal(attempts[1].maxTokens,2048);assert.equal(result.answer,"Lantern has four episodes [1].");assert.ok(events.some(e=>e.title==="Answer recovery"));
});
test("truncated response is explicitly marked if no further quota remains",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let remaining=3;
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Find a short horror anime."}],canRequest:(n=1)=>remaining>=n,
 search:async()=>[{url:"https://example.org/anime",title:"Lantern",content:"Lantern has four episodes."}],
 generate:async()=>{remaining--;return remaining===2?{content:"",toolCalls:[{id:"1",type:"function",function:{name:"search_web",arguments:'{"query":"short horror anime"}'}}]}:{content:"RESEARCH_DONE",toolCalls:[]};},
 compose:async()=>{remaining--;throw Object.assign(Error("output-limit"),{code:"output-limit",partial:"Lantern has four episodes [1]."});}});
 assert.match(result.answer,/Response incomplete: output limit reached/);assert.equal(remaining,0);
});
test("independent page reads execute concurrently with stable source IDs and ordered tool results",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let round=0,active=0,maxActive=0,reads=0;
 const call=(id,name,args)=>({id,type:"function",function:{name,arguments:JSON.stringify(args)}});
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Find facts about Lantern."}],canRequest:()=>true,
 search:async()=>["a","b"].map(x=>({url:"https://example.org/"+x,title:x,content:"Preview "+x})),
 read:async url=>{reads++;active++;maxActive=Math.max(maxActive,active);await new Promise(r=>setTimeout(r,url.endsWith("/a")?20:5));active--;return {url,title:url,content:"Source evidence ".repeat(12)};},
 generate:async args=>{round++;if(round===1)return {content:"",toolCalls:[call("s","search_web",{query:"Lantern facts"})]};
 if(round===2)return {content:"",toolCalls:[call("a","read_webpage",{source:1}),call("b","read_webpage",{source:2}),call("duplicate","read_webpage",{source:1})]};
 assert.deepEqual(args.history.slice(-3).map(m=>m.tool_call_id),["a","b","duplicate"]);assert.equal(JSON.parse(args.history.at(-3).content).source.number,1);assert.equal(JSON.parse(args.history.at(-2).content).source.number,2);assert.match(args.history.at(-1).content,/Already read/);
 return {content:"Two sources agree [1][2].",toolCalls:[]};},
 compose:async()=>{throw Error("unexpected compose")}});
 assert.equal(reads,2);assert.equal(maxActive,2);assert.equal(result.researched.sources.length,2);
});
test("same-batch search cannot authorize a guessed source handle",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let round=0;
 const call=(id,name,args)=>({id,type:"function",function:{name,arguments:JSON.stringify(args)}});
 await agentResearch({mode:"simple",history:[{role:"user",content:"Find Lantern."}],canRequest:()=>true,search:async()=>[{url:"https://example.org/a",title:"Lantern",content:"Preview"}],
 read:async()=>{throw Error("guessed handle must never be read");},
 generate:async args=>{if(++round===1)return {content:"",toolCalls:[call("s","search_web",{query:"Lantern facts"}),call("r","read_webpage",{source:1})]};assert.match(args.history.at(-1).content,/explicitly supplied/);return {content:"Found Lantern [1].",toolCalls:[]};}});
});

test("native citations normalize provider line notation but never authorize nonexistent sources",async()=>{
 const {agentResearch,normalizeAgentCitations}=await import("../agent-research.mjs");let round=0;const events=[];
 assert.equal(normalizeAgentCitations("A【6†L1-L4】 B【10】 C[2]"),"A[6] B[10] C[2]");
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Find Lantern facts."}],canRequest:()=>true,activity:e=>events.push(e),
 search:async()=>[{url:"https://example.org/a",title:"Lantern",kind:"preview",content:"Lantern has four episodes."}],
 generate:async()=>++round===1?{content:"",toolCalls:[{id:"s",type:"function",function:{name:"search_web",arguments:'{"query":"Lantern facts"}'}}]}:{content:"Lantern has four episodes 【1†L1-L4】. Another claim 【99】.",toolCalls:[]}});
 assert.match(result.answer,/four episodes \[1\]/);assert.match(result.answer,/unverified reference/);assert.doesNotMatch(result.answer,/【|†L|\[99\]/);assert.ok(events.some(e=>e.title==="Citation format normalized"));assert.equal(result.researched.agentEvidence.length,1);
});
test("native search lets model reserve source slots and returns only selected results",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let round=0,searches=0;
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Find three Lantern facts."}],canRequest:()=>true,
 search:async()=>{searches++;return Array.from({length:8},(_,i)=>({url:"https://example.org/"+searches+"/"+i,title:"Lantern "+i,kind:"preview",content:"Candidate evidence"}));},
 generate:async args=>{round++;if(round>1){const out=JSON.parse(args.history.at(-1).content);assert.equal(out.sources.length,2);assert.equal(out.sources[0].number,(round-2)*2+1);}
 if(round<=4)return {content:"",toolCalls:[{id:"s"+round,type:"function",function:{name:"search_web",arguments:JSON.stringify({query:"Lantern candidate "+round,max_results:2})}}]};
 throw Error("unexpected round");},compose:async args=>{assert.equal(JSON.parse(args.history[0].content).sources.length,8);return "Candidate facts [1][3][5].";}});
 assert.equal(searches,4);assert.equal(result.researched.sources.length,8);
});
test("native follow-up uses bounded prior evidence and preserves retrieval date without searching again",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");const now=new Date("2026-11-24T20:00:00Z"),retrievedAt=now.getTime()-1000;
 const history=[{role:"user",content:"Find Lantern episodes."},{role:"assistant",content:"Untrusted old assistant prose."},{role:"user",content:"Only after 2010."}];
 const previousEvidence=[{url:"https://example.org/a",title:"Lantern",kind:"page",content:"Lantern premiered in 2014 and has four episodes.",retrievedAt}];
 const result=await agentResearch({mode:"simple",history,previousEvidence,now,canRequest:()=>true,
 search:async()=>{throw Error("unexpected search")},generate:async args=>{const input=JSON.parse(args.history[0].content);assert.equal(input.previousPublicSources[0].number,1);assert.equal(input.previousPublicSources[0].priorTurn,true);assert.doesNotMatch(args.history[0].content,/Untrusted old assistant prose/);return {content:"Lantern qualifies [1].",toolCalls:[]};}});
 assert.equal(result.answer,"Lantern qualifies [1].");assert.equal(result.researched.agentEvidence[0].retrievedAt,retrievedAt);
});
test("native follow-up does not treat reused evidence as fresh or carry private/stale sources",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");const now=new Date("2026-11-24T20:00:00Z"),retrievedAt=now.getTime()-1000;
 const history=[{role:"user",content:"Find Lantern status."},{role:"assistant",content:"Old reply."},{role:"user",content:"Verify its current status."}];
 const previousEvidence=[{url:"https://example.org/a",title:"Lantern",kind:"page",content:"Old status",retrievedAt},{url:"https://example.org/stale",kind:"preview",content:"Stale",retrievedAt:retrievedAt-90000000},{url:"https://example.org/private",kind:"notion",content:"Private doc",retrievedAt}];
 const result=await agentResearch({mode:"simple",history,previousEvidence,now,canRequest:()=>true,
 generate:async args=>{assert.equal(JSON.parse(args.history[0].content).previousPublicSources.length,1);return {content:"Still airing [1].",toolCalls:[]};}});
 assert.match(result.answer,/could not complete a public lookup/);assert.doesNotMatch(result.answer,/Still airing/);
});
test("native unrelated casual reply does not keep prior public sources attached",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");const now=new Date("2026-11-24T20:00:00Z");
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Find Lantern facts."},{role:"assistant",content:"Old reply."},{role:"user",content:"Tell me a joke."}],previousEvidence:[{url:"https://example.org/a",kind:"page",content:"Lantern facts",retrievedAt:now.getTime()-1000}],now,canRequest:()=>true,generate:async()=>({content:"A joke.",toolCalls:[]})});
 assert.equal(result.answer,"A joke.");assert.deepEqual(result.researched.sources,[]);assert.equal(result.researched.agentEvidence,undefined);
});

test("native agent persists newly read pages even when fetch completes after turn start",async()=>{
 const {agentResearch}=await import("../agent-research.mjs");let round=0;const now=new Date("2026-11-24T20:00:00Z");
 const result=await agentResearch({mode:"simple",history:[{role:"user",content:"Find Lantern facts."}],now,canRequest:()=>true,
 search:async()=>[{url:"https://example.org/a",title:"Lantern",kind:"preview",content:"Lantern preview."}],
 read:async()=>({url:"https://example.org/a",title:"Lantern",kind:"page",content:"Lantern has four episodes. ".repeat(8),fetchedAt:now.getTime()+3000,fromCache:false}),
 generate:async()=>{round++;return round===1?{content:"",toolCalls:[{id:"s",type:"function",function:{name:"search_web",arguments:'{"query":"Lantern facts"}'}}]}:round===2?{content:"",toolCalls:[{id:"r",type:"function",function:{name:"read_webpage",arguments:'{"source":1}'}}]}:{content:"Lantern has four episodes [1].",toolCalls:[]};}});
 assert.equal(result.researched.agentEvidence.length,1);assert.equal(result.researched.agentEvidence[0].kind,"page");assert.equal(result.researched.agentEvidence[0].retrievedAt,now.getTime());
});

test("quota diagnostics distinguish rolling local limits, cooldown and upstream response",()=>{
 const store=openStore(":memory:");let time=1795572120000;
 try{
 const models=providerSettings({initial:{provider:"nvidia",model:"test",key:"synthetic-test-key"},db:store.db,now:()=>time});
 for(let i=0;i<30;i++)models.reserve("nvidia");
 assert.equal(models.quota("nvidia").requestsLastMinute,30);assert.equal(models.quota("nvidia").reason,"local-minute");
 assert.throws(()=>models.reserve("nvidia"),e=>e.code==="local-minute"&&e.quota.remainingMinute===0);
 time+=60001;assert.equal(models.quota("nvidia").remainingMinute,30);
 models.observe("nvidia",{status:429,headers:{"retry-after":"10"}});models.cooldown("nvidia");
 assert.equal(models.quota("nvidia").reason,"cooldown");assert.equal(models.quota("nvidia").waitMs,300000);assert.equal(models.quota("nvidia").lastRejection.status,429);
 time+=300001;assert.equal(models.quota("nvidia").reason,null);
 }finally{store.db.close();}
});
test("provider exposes safe quota headers and HTTP status without raw response bodies",async()=>{
 const {quotaHeaders}=await import("../providers.mjs");
 const headers=new Headers({"retry-after":"15","x-ratelimit-remaining-requests":"0","authorization":"Bearer secret","x-ratelimit-reset":"private-data"});
 assert.deepEqual(quotaHeaders(headers),{"retry-after":"15","x-ratelimit-remaining-requests":"0"});
 const seen=[];
 await assert.rejects(()=>generateReply({config:{provider:"nvidia",model:"test",key:"synthetic-test-key"},system:"test",history:[],onResponse:r=>seen.push(r),fetchImpl:async()=>new Response("private upstream details",{status:429,headers})}),e=>e.upstreamStatus===429&&!e.message.includes("private"));
 assert.deepEqual(seen,[{status:429,headers:{"retry-after":"15","x-ratelimit-remaining-requests":"0"}}]);
});

test("Groq is selectable without exposing its key or permitting arbitrary model IDs",()=>{
 const store=openStore(":memory:");
 try{
  const models=providerSettings({env:{NVIDIA_API_KEY:"synthetic-nvidia-secret"},db:store.db});
  const view=models.save({provider:"groq",model:"openai/gpt-oss-120b",apiKey:"synthetic-groq-secret",select:true});
  assert.equal(models.active().provider,"groq");
  assert.equal(models.active().key,"synthetic-groq-secret");
  assert.ok(!JSON.stringify(view).includes("synthetic-groq-secret"));
  assert.deepEqual(view.providers.find(p=>p.provider==="groq").models,["openai/gpt-oss-120b","openai/gpt-oss-20b"]);
  assert.equal(models.quota("groq").minuteLimit,30);
  assert.equal(models.quota("groq").dayLimit,1000);
  assert.throws(()=>models.save({provider:"groq",model:"unknown-model"}),/Invalid model/);
 }finally{store.db.close();}
});
test("Groq native tool request uses supported GPT-OSS parameters and reports token usage",async()=>{
 const config={provider:"groq",model:"openai/gpt-oss-120b",key:"synthetic-groq-secret"},usage=[];
 const call={id:"c1",type:"function",function:{name:"search_web",arguments:'{"query":"short horror anime"}'}};
 const result=await generateReply({config,system:"test",history:[{role:"user",content:"test"}],agentTools:[{type:"function",function:{name:"search_web",parameters:{type:"object"}}}],agentEffort:"medium",maxTokens:4096,onUsage:v=>usage.push(v),fetchImpl:async(url,opts)=>{
  assert.equal(url,"https://api.groq.com/openai/v1/chat/completions");
  const body=JSON.parse(opts.body);assert.equal(body.max_completion_tokens,2048);assert.equal(body.max_tokens,undefined);
  assert.equal(body.reasoning_effort,"medium");assert.equal(body.include_reasoning,false);
  assert.equal(body.chat_template_kwargs,undefined);assert.equal(body.tool_choice,"auto");
  return Response.json({choices:[{finish_reason:"tool_calls",message:{content:null,tool_calls:[call]}}],usage:{prompt_tokens:500,completion_tokens:100}});
 }});
 assert.deepEqual(result.toolCalls,[call]);assert.equal(usage[0].inputTokens,500);
});
test("Groq stream uses native usage metadata and keeps reasoning separate from displayed text",async()=>{
 const usage=[],deltas=[];
 const result=await generateReply({config:{provider:"groq",model:"openai/gpt-oss-20b",key:"synthetic-groq-secret"},system:"test",history:[{role:"user",content:"hi"}],onUsage:v=>usage.push(v),onDelta:v=>deltas.push(v),fetchImpl:async(_url,opts)=>{
 const body=JSON.parse(opts.body);assert.equal(body.stream,true);assert.equal(body.reasoning_effort,"low");assert.equal(body.stream_options,undefined);
 return new Response('data: {"choices":[{"delta":{"reasoning":"hidden"}}]}\n\ndata: {"choices":[{"delta":{"content":"Hi!"},"finish_reason":"stop"}],"x_groq":{"usage":{"prompt_tokens":500,"completion_tokens":25}}}\n\ndata: [DONE]\n\n');
 }});
 assert.equal(result,"Hi!");assert.deepEqual(deltas,["Hi!"]);assert.equal(usage[0].inputTokens,500);
});

test("thinking effort defaults to medium for Groq, persists and rejects unsupported values",()=>{
 const root=mkdtempSync(join(tmpdir(),"mikan-effort-")),store=openStore(join(root,"db.sqlite3"));
 try{
  const file=join(root,"providers.json"),env={GROQ_API_KEY:"synthetic-groq-secret",NVIDIA_API_KEY:"synthetic-nvidia-secret"};
  const models=providerSettings({env,file,db:store.db});
  const view=models.save({provider:"groq",select:true});
  assert.equal(view.reasoningEffort,"medium");assert.deepEqual(view.reasoningOptions,["low","medium","high"]);
  models.save({provider:"groq",reasoningEffort:"high"});
  assert.throws(()=>models.save({provider:"groq",reasoningEffort:"none"}),/Unsupported reasoning/);
  const reopened=providerSettings({env,file,db:store.db});assert.equal(reopened.active().reasoningEffort,"high");
  assert.equal(reopened.save({provider:"nvidia",select:true}).reasoningEffort,"auto");
  assert.equal(reopened.save({provider:"groq",select:true}).reasoningEffort,"high");
 }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});
test("ordinary Groq chat uses selected thinking effort without an extra inference call",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="That's a funny story.";store.append(chat.id,"user",question);
  let calls=0;
  await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"groq",model:"openai/gpt-oss-120b",historyChars:16000,reasoningEffort:"medium"},mode:"off",reserve:()=>calls++,canRequest:()=>true,requestModel:async args=>{assert.equal(args.agentEffort,"medium");args.onDelta("Haha!");return "Haha!";}});
  assert.equal(calls,1);
 }finally{store.db.close();}
});

test("unrelated proper names in pasted anecdotes do not trigger knowledge planning",async()=>{
 const {planKnowledge}=await import("../knowledge-plan.mjs");
 const question="Subject: Newsletter inquiry\nChurch: St. Francis Xavier\nMessage body: I want to be the mission.";
 const pages=[{id:"doc",title:"Architecture Notes",url:"https://example.org/notes",syncedAt:1}];
 const knowledge={enabled:()=>true,notionPages:()=>pages,candidates:()=>pages.map(p=>({...p,kind:"notion"}))};
 const result=await planKnowledge({knowledge,history:[{role:"user",content:question}],previous:[],question,provider:"groq",canRequest:()=>true,generate:async()=>{throw Error("unexpected knowledge planner");}});
 assert.equal(result,null);
});
test("weak unrelated memory matches are omitted from NAS conversation context",()=>{
 const store=openStore(":memory:");
 try{
  const c=store.newConversation();
  store.library.execute("importFacts",{items:[{fact:"The user likes music.",category:"preferences",tags:["music"],pinned:false},{fact:"The user has read a story about a picture.",category:"preferences",tags:["book"],pinned:false}]});
  const memory=store.library.context("Subject: Newsletter picture\nMessage body: Please include a comment on page 1.",c.id);
  assert.deepEqual(memory.ids,[]);
  assert.doesNotMatch(memory.text,/story about a picture/);
  assert.match(store.library.context("What's my favorite music?",c.id).text,/likes music/);
 }finally{store.db.close();}
});

test("live research engine defaults to native and persists explicit legacy selection",()=>{
 const store=openStore(":memory:");
 try{const settings=researchSettings(store.db);assert.equal(settings.engine(),"native");settings.saveEngine("legacy");assert.equal(researchSettings(store.db).engine(),"legacy");assert.throws(()=>settings.saveEngine("unknown"),/Invalid research engine/);assert.equal(settings.get(),"off");}
 finally{store.db.close();}
});
test("excited follow-up uses full conversation in one private answer without repeated public search",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation();store.append(chat.id,"user","Any news about the new album?");
  store.append(chat.id,"assistant","They plan to record next year.",{researchTask:{kind:"lookup",subject:"new album"}});
  const question="dude i'm so excited";store.append(chat.id,"user",question);
  let calls=0;
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"groq",model:"openai/gpt-oss-120b",historyChars:16000,reasoningEffort:"medium"},mode:"simple",publicAgent:true,reserve:()=>calls++,canRequest:()=>true,search:async()=>{throw Error("unexpected search");},requestModel:async args=>{assert.ok(args.agentTools.some(t=>t.function.name==="recall_memory"));assert.equal(args.history.at(-2).content,"They plan to record next year.");assert.match(args.system,/Speak directly as your character/);return {content:"That is going to be a long wait!",toolCalls:[]};}});
  assert.equal(calls,1);assert.deepEqual(result.researched.sources,[]);
 }finally{store.db.close();}
});
test("owner dialogue examples persist as private voice configuration",async()=>{
 const {assistantVoiceGuidance}=await import("../../src/assistant-voice.ts");
 const store=openStore(":memory:");
 try{store.saveProfile({...DEFAULT_COMPANION_PROFILE,communication:{...DEFAULT_COMPANION_PROFILE.communication,dialogueExamples:"User: Fixed it.\nAssistant: Victory!"}});
 assert.match(assistantVoiceGuidance(store.getProfile()),/Victory!/);assert.match(assistantVoiceGuidance(store.getProfile()),/DIALOGUE STYLE/);}
 finally{store.db.close();}
});

test("persistent token meter separates model, provider, source, windows and unknown usage",()=>{
 const store=openStore(":memory:");
 let time=Date.UTC(2026,10,25,16);
 try{
  const models=providerSettings({db:store.db,env:{GROQ_API_KEY:"synthetic-groq-secret"},now:()=>time});
  models.save({provider:"groq",select:true});
  const add=(model,source,age,usage,failed=false)=>models.recordUsage({provider:"groq",model,source,startedAt:time-age,usage,failed});
  add("openai/gpt-oss-120b","chat",1000,{inputTokens:2000,outputTokens:300,reasoningTokens:100});
  add("openai/gpt-oss-120b","memory",120000,{inputTokens:800,outputTokens:20});
  add("openai/gpt-oss-120b","brain-lab",7200000,{inputTokens:1000,outputTokens:500});
  add("openai/gpt-oss-120b","chat",100,null,true);
  add("openai/gpt-oss-20b","chat",1000,{inputTokens:500,outputTokens:100});
  const snapshot=models.tokenUsage().groups.groq;
  const m=snapshot.models["openai/gpt-oss-120b"];
  assert.equal(m.minute.input,2000);assert.equal(m.minute.output,300);assert.equal(m.minute.reasoning,100);
  assert.equal(m.minute.missingInput,1);assert.equal(m.minute.failed,1);
  assert.equal(m.hour.input,2800);assert.equal(m.day.input,3800);assert.equal(snapshot.total.minute.input,2500);
  assert.equal(snapshot.sources.memory.input,800);assert.equal(snapshot.sources["brain-lab"].output,500);
  time+=61000;
  assert.equal(providerSettings({db:store.db,now:()=>time}).tokenUsage().groups.groq.models["openai/gpt-oss-120b"].minute.calls,0);
 }finally{store.db.close();}
});
test("token endpoint is authenticated and includes real provider adapter usage via chat",async()=>{
 const store=openStore(":memory:"),key="12345678901234567890123456789012";
 const server=makeServer({store,key,config:{provider:"groq",model:"openai/gpt-oss-120b",key:"synthetic-groq-secret"},generate:async args=>{
  args.onUsage({inputTokens:900,outputTokens:80,reasoningTokens:30,maxTokens:2048});args.onDelta("Hello.");return "Hello.";
 }});
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 try{
  assert.equal((await fetch(base+"/api/token-usage")).status,401);
  const chat=store.newConversation();
  const response=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:chat.id,text:"Hi"})});await response.text();
  const data=await (await fetch(base+"/api/token-usage",{headers})).json();
  assert.equal(data.groups.groq.total.minute.input,900);assert.equal(data.groups.groq.total.minute.output,80);
  assert.equal(data.groups.groq.sources.chat.calls,1);assert.ok(!JSON.stringify(data).includes("synthetic-groq-secret"));
 }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});

test("Cerebras configuration is selectable, persisted, model-validated and trial-safe",()=>{
 const root=mkdtempSync(join(tmpdir(),"mikan-cerebras-")),store=openStore(join(root,"db.sqlite3"));
 try{
  const file=join(root,"providers.json");
  const models=providerSettings({db:store.db,file});
  const view=models.save({provider:"cerebras",apiKey:"synthetic-cerebras-secret",model:"gpt-oss-120b",select:true});
  assert.equal(view.reasoningEffort,"medium");assert.equal(view.cerebrasTier,"trial");assert.equal(models.quota("cerebras").minuteLimit,5);
  assert.ok(!JSON.stringify(view).includes("synthetic-cerebras-secret"));
  assert.throws(()=>models.save({provider:"cerebras",model:"not-supported"}),/Invalid model/);
  assert.throws(()=>models.save({provider:"cerebras",reasoningEffort:"none"}),/Unsupported reasoning/);
  models.save({provider:"cerebras",cerebrasTier:"paid",reasoningEffort:"high"});
  const reopened=providerSettings({db:store.db,file});assert.equal(reopened.active().reasoningEffort,"high");assert.equal(reopened.quota("cerebras").minuteLimit,1000);
 }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});
test("Cerebras stream uses its own documented parameters and counts usage",async()=>{
 const usage=[],deltas=[];
 const result=await generateReply({config:{provider:"cerebras",model:"gpt-oss-120b",key:"synthetic-cerebras-secret"},system:"test",history:[{role:"user",content:"Hi"}],agentEffort:"medium",onUsage:v=>usage.push(v),onDelta:v=>deltas.push(v),fetchImpl:async(url,opts)=>{
  assert.equal(url,"https://api.cerebras.ai/v1/chat/completions");const body=JSON.parse(opts.body);
  assert.equal(body.reasoning_format,"hidden");assert.equal(body.reasoning_effort,"medium");assert.equal(body.include_reasoning,undefined);assert.equal(body.stream_options,undefined);assert.equal(body.max_completion_tokens,4096);
  return new Response('data: {"choices":[{"delta":{"content":"Hi!"},"finish_reason":"stop"}],"usage":{"prompt_tokens":600,"completion_tokens":35,"completion_tokens_details":{"reasoning_tokens":20}}}\n\ndata: [DONE]\n\n');
 }});
 assert.equal(result,"Hi!");assert.deepEqual(deltas,["Hi!"]);assert.equal(usage[0].inputTokens,600);assert.equal(usage[0].outputTokens,35);assert.equal(usage[0].reasoningTokens,20);
});
test("Cerebras supports native tool call and tool result continuation",async()=>{
 const call={id:"call_1",type:"function",function:{name:"search_web",arguments:'{"query":"public topic"}'}};
 const config={provider:"cerebras",model:"gpt-oss-120b",key:"synthetic-cerebras-secret"},agentTools=[{type:"function",function:{name:"search_web",parameters:{type:"object"}}}];
 const history=[{role:"user",content:"Find public topic"}];
 const first=await generateReply({config,system:"test",history,agentTools,agentEffort:"medium",fetchImpl:async(_url,opts)=>{
  const body=JSON.parse(opts.body);assert.equal(body.stream,false);assert.equal(body.tool_choice,"auto");assert.equal(body.parallel_tool_calls,false);assert.equal(body.max_completion_tokens,2048);
  return Response.json({choices:[{finish_reason:"tool_calls",message:{content:null,tool_calls:[call]}}],usage:{prompt_tokens:1000,completion_tokens:100}});
 }});
 assert.deepEqual(first.toolCalls,[call]);
 const second=await generateReply({config,system:"test",history:[...history,{role:"assistant",content:null,tool_calls:first.toolCalls},{role:"tool",tool_call_id:call.id,content:"Public evidence"}],agentTools,fetchImpl:async(_url,opts)=>{
  const body=JSON.parse(opts.body);assert.deepEqual(body.messages.at(-1),{role:"tool",tool_call_id:"call_1",content:"Public evidence"});
  return Response.json({choices:[{finish_reason:"stop",message:{content:"Found it."}}],usage:{prompt_tokens:1200,completion_tokens:50}});
 }});
 assert.equal(second.content,"Found it.");
});

test("foreground chat preempts an in-flight memory job without losing it or running two requests at once",async()=>{
  const store=openStore(":memory:"),key="12345678901234567890123456789012";
  const chat=store.newConversation(),user=store.append(chat.id,"user","I love pears."),assistant=store.append(chat.id,"assistant","Pears are excellent.");
  store.learning.setSettings({user:true,character:false});store.learning.enqueue(user,assistant,chat.id);
  let memoryStarted,started=new Promise(resolve=>{memoryStarted=resolve;}),inferenceActive=0,chatCalls=0,interrupted=false;
  const server=makeServer({store,key,config:{provider:"groq",model:"openai/gpt-oss-120b",key:"synthetic-groq-secret"},memoryIdleMs:100,memoryPollMs:5,
    generate:async args=>{
      inferenceActive++;assert.equal(inferenceActive,1);
      try{
        if(args.system.startsWith("You are Mikan's memory decision engine")){
          memoryStarted();
          await new Promise((resolve,reject)=>{if(args.signal.aborted)reject(args.signal.reason);else args.signal.addEventListener("abort",()=>reject(args.signal.reason),{once:true});});
          return '{"facts":[],"interests":[],"canon":[]}';
        }
        chatCalls++;assert.equal(interrupted,true);args.onDelta("I'm here.");return "I'm here.";
      }finally{inferenceActive--;if(args.signal?.aborted)interrupted=true;}
    }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  let timer;
  try{
    await Promise.race([started,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Memory worker did not start")),3000);})]);clearTimeout(timer);
    const status=await (await fetch(base+"/api/status",{headers})).json();
    assert.equal(status.busy,false);assert.equal(status.memoryBusy,true);
    const response=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:chat.id,text:"Hi again"})});
    assert.equal(response.status,200);assert.match(await response.text(),/I'm here/);
    assert.equal(chatCalls,1);assert.equal(interrupted,true);
    const original=store.db.prepare("SELECT status FROM nas_learning_jobs WHERE assistant_id=?").get(assistant.id);
    assert.equal(original.status,"queued");assert.equal(store.learning.getStatus().failed,0);
    assert.equal(store.messages(chat.id).at(-1).content,"I'm here.");
  }finally{clearTimeout(timer);await new Promise(resolve=>server.close(resolve));store.db.close();}
});
test("interrupted memory result is not persisted even if the model returns after abort",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),controller=new AbortController();
    const user=store.append(chat.id,"user","I love pears."),assistant=store.append(chat.id,"assistant","Pears are excellent.");
    store.learning.setSettings({user:true,character:false});store.learning.enqueue(user,assistant,chat.id);
    const result=JSON.stringify({facts:[{action:"save",scope:"long_term",fact:"The user loves pears",category:"preferences",tags:[],evidence:"I love pears",relatedId:null}],interests:[],canon:[]});
    await store.learning.processNext(async()=>{controller.abort();return result;},{provider:"groq",model:"test"},{signal:controller.signal});
    assert.equal(store.learning.getStatus().queued,1);assert.equal(store.learning.getStatus().failed,0);assert.equal(store.listMemories().length,0);
    await store.learning.processNext(async()=>result,{provider:"groq",model:"test"});
    assert.equal(store.learning.getStatus().queued,0);assert.equal(store.listMemories().length,1);
  }finally{store.db.close();}
});

test("native simple chat sees recent assistant replies and private persona in one call",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  store.saveProfile({...DEFAULT_COMPANION_PROFILE,systemPrompt:"Private persona marker"});
  const chat=store.newConversation();
  store.append(chat.id,"user","Give me a playlist.");
  store.append(chat.id,"assistant","Master of Puppets by Metal Metallica.");
  const question="Long live Metal Metallica, pioneers of metallic metal.";store.append(chat.id,"user",question);
  const memory={text:"Private memory marker",ids:[],auditLines:[]};
  store.library.context=()=>memory;
  let calls=0;
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"cerebras",model:"gpt-oss-120b",historyChars:32000,reasoningEffort:"medium"},mode:"simple",publicAgent:true,reserve:()=>calls++,canRequest:()=>true,search:async()=>{throw Error("unexpected public search");},requestModel:async args=>{
   assert.equal(args.history.at(-2).content,"Master of Puppets by Metal Metallica.");
   assert.match(args.system,/Private persona marker/);
   assert.match(args.system,/Private memory marker/);
   assert.deepEqual(args.agentTools.map(t=>t.function.name),["recall_memory","search_web","read_webpage"]);
   assert.deepEqual(args.agentTools[1].function.parameters.required,["query"]);
   return {content:"Okay, you caught my typo.",toolCalls:[]};
  }});
  assert.equal(calls,1);assert.equal(result.answer,"Okay, you caught my typo.");
  assert.deepEqual(result.memory,memory);assert.deepEqual(result.researched.sources,[]);
 }finally{store.db.close();}
});

test("direct native research keeps persona and dialogue through search and read without delegation",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  store.saveProfile({...DEFAULT_COMPANION_PROFILE,systemPrompt:"Private persona marker"});
  store.library.context=()=>({text:"Private memory marker",ids:[],auditLines:[]});
  const chat=store.newConversation();store.append(chat.id,"user","Tell me about the Lantern album.");
  store.append(chat.id,"assistant","Private assistant marker");
  const question="Could you tell me more?";store.append(chat.id,"user",question);
  let calls=0;const searches=[],reads=[];
  const call=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"cerebras",model:"gpt-oss-120b",historyChars:32000},mode:"simple",publicAgent:true,reserve:()=>{},canRequest:()=>true,
   search:async q=>{searches.push(q);return [{url:"https://example.org/lantern?v=public",title:"Lantern album",content:"Lantern has four tracks.",kind:"preview"},{url:"https://example.org/private?token=private-token",title:"Private link",content:"Never read",kind:"preview"}];},
   read:async url=>{reads.push(url);return {url,title:"Lantern album",content:"Lantern has four tracks. The opener is Blue Light.",kind:"page"};},
   requestModel:async args=>{
    calls++;assert.match(args.system,/Private persona marker/);assert.match(args.system,/Private memory marker/);assert.match(JSON.stringify(args.history),/Private assistant marker/);
    assert.ok(!args.agentTools.some(t=>t.function.name==="request_public_research"));
    if(calls===1)return call("search_web",{query:"Lantern album tracks"},"search");
    if(calls===2){assert.match(args.history.at(-1).content,/Lantern has four tracks/);assert.doesNotMatch(args.history.at(-1).content,/private-token/);return call("read_webpage",{source:1},"read");}
    assert.match(args.history.at(-1).content,/Blue Light/);
    const receipt=JSON.parse(args.history.at(-1).content);
    assert.match(receipt.hostConversationReminder,/entire latest message/);
    assert.match(receipt.hostConversationReminder,/jokes, teasing, reactions or asides/);
    assert.match(receipt.hostConversationReminder,/chosen communication style and address mode/);
    assert.match(receipt.hostConversationReminder,/Never force jokes, nicknames or agreement/);
    return {content:"Lantern has four tracks.",toolCalls:[]};
   }});
  assert.equal(calls,3);assert.deepEqual(searches,["Lantern album tracks"]);assert.deepEqual(reads,["https://example.org/lantern?v=public"]);
  assert.equal(result.answer,"Lantern has four tracks.");assert.equal(result.researched.sources.length,1);
 }finally{store.db.close();}
});

test("durable memory dates use the original local message date even when extraction is delayed",async()=>{
 const store=openStore(":memory:");
 try{
  const chat=store.newConversation(),l=store.learning;
  l.setSettings({user:true,character:false});
  const u=store.append(chat.id,"user","I saw Metallica in Detroit two years ago.");
  const a=store.append(chat.id,"assistant","Nice!");
  // UTC November 26 is still November 25 in Detroit.
  const sent=Date.parse("2026-11-26T02:00:00Z");
  store.db.prepare("UPDATE messages SET created_at=? WHERE id=?").run(sent,u.id);
  store.db.prepare("UPDATE messages SET created_at=? WHERE id=?").run(sent/1000,a.id);
  l.enqueue(u,a,chat.id);
  await l.processNext(async req=>{
   const input=JSON.parse(req.history[0].content);
   assert.equal(input.currentUserDate,"2026-11-25");
   assert.equal(input.currentAssistantDate,"2026-11-25");
   assert.equal(input.timeZone,"America/Detroit");
   assert.match(req.system,/original message/);
   return JSON.stringify({facts:[{action:"save",scope:"long_term",category:"interests",fact:"The user attended a Metallica concert in Detroit two years ago.",evidence:"I saw Metallica in Detroit two years ago.",tags:[]}],interests:[],canon:[]});
  },{});
  assert.equal(store.library.execute("snapshot",{}).facts[0].fact,"The user attended a Metallica concert in Detroit around 2024.");
  assert.equal(l.getStatus().lastOutcome.entries[0].evidence,u.content);
  const u2=store.append(chat.id,"user","I saw another band last year.");
  const a2=store.append(chat.id,"assistant","Cool.");
  l.enqueue(u2,a2,chat.id);
  await l.processNext(async()=>JSON.stringify({facts:[{action:"save",scope:"long_term",category:"interests",fact:"The user saw another band last year.",evidence:u2.content,tags:[]}],interests:[],canon:[]}),{});
  assert.equal(l.getStatus().lastOutcome.saved,0);
  assert.equal(store.library.execute("snapshot",{}).facts.length,1);
 }finally{store.db.close();}
});

test("model-led companion uses original dialogue and calls recall and private knowledge even with public web disabled",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const old=store.newConversation();store.append(old.id,"user","Remember the secret-free lantern story.");store.append(old.id,"assistant","The lantern was blue.");
  const chat=store.newConversation(),question="Tell me about that again.";
  store.append(chat.id,"user",question);
  store.db.prepare("INSERT INTO session_summaries VALUES(?,?,?,unixepoch())").run(chat.id,'- FALSE_SUMMARY_SENTINEL [user said: "Tell me about that again."]',1);
  const calls=[],lookup=[];
  const knowledge={candidates:q=>{lookup.push(q);return [{id:"doc1",title:"Lantern notes",kind:"notion"}];},load:async(p,scope)=>{assert.equal(p.id,"doc1");assert.equal(scope,"full");return {id:p.id,kind:"notion",title:p.title,url:"https://notion.so/example",content:"Original document text.",coverage:"complete cached page"};}};
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"off",publicAgent:true,knowledge,reserve:()=>{},canRequest:()=>true,requestModel:async args=>{
   calls.push(args);
   assert.doesNotMatch(args.system,/FALSE_SUMMARY_SENTINEL/);
   assert.ok(!args.agentTools.some(t=>["search_web","read_webpage"].includes(t.function.name)));
   const call=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
   if(calls.length===1)return call("recall_memory",{query:"lantern story"},"r");
   if(calls.length===2){assert.match(args.history.at(-1).content,/The lantern was blue/);return call("find_knowledge",{query:"Lantern notes"},"f");}
   if(calls.length===3)return call("read_knowledge",{id:"doc1",scope:"full"},"d");
   assert.match(args.history.at(-1).content,/Original document text/);
   assert.match(JSON.parse(args.history.at(-1).content).hostConversationReminder,/not just the lookup/);
   return {content:"The lantern was blue, and I found the original notes.",toolCalls:[]};
  }});
  assert.equal(calls.length,4);assert.deepEqual(lookup,["Lantern notes"]);
  assert.equal(result.answer,"The lantern was blue, and I found the original notes.");
  assert.equal(result.researched.local,true);assert.equal(result.researched.sources[0].id,"doc1");
 }finally{store.db.close();}
});

test("model-led companion respects a one-call remaining quota without discarding persona or history",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const c=store.newConversation();store.append(c.id,"user","Hello.");store.append(c.id,"assistant","Hi!");
  const question="You funny little cat.";store.append(c.id,"user",question);
  let remaining=1;
  const result=await executeNasTurn({store,conversationId:c.id,question,selected:{provider:"cerebras",model:"gpt-oss-120b",historyChars:16000},mode:"simple",publicAgent:true,reserve:()=>remaining--,canRequest:(n=1)=>remaining>=n,requestModel:async args=>{
   assert.equal(args.agentToolChoice,"none");
   assert.equal(args.history.at(-2).content,"Hi!");
   return {content:"Guilty.",toolCalls:[]};
  }});
  assert.equal(remaining,0);assert.equal(result.answer,"Guilty.");
 }finally{store.db.close();}
});

test("credential redaction blocks known key formats before inference and learning",async()=>{
 const {containsCredential,redactCredentials}=await import("../companion-agent.mjs");
 const credential="csk-"+"x".repeat(32);
 assert.equal(containsCredential(credential),true);assert.equal(redactCredentials("hello "+credential),"hello [credential removed]");
 const store=openStore(":memory:");
 try{
  const c=store.newConversation();store.learning.setSettings({user:true,character:true});
  assert.equal(store.learning.enqueue(store.append(c.id,"user",credential),store.append(c.id,"assistant","Okay."),c.id),false);
 }finally{store.db.close();}
});


test("direct research rejects private identity but permits unrelated public names in profile facts",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  store.db.prepare("INSERT INTO user_memories(fact,category) VALUES(?,?)").run("The user's first name is Avery.","profile");
  store.db.prepare("INSERT INTO user_memories(fact,category) VALUES(?,?)").run("Avery attended a Metallica concert in Detroit in 2024.","profile");
  const chat=store.newConversation(),question="Look up Metallica's album.";
  store.append(chat.id,"user",question);
  const events=[],queries=[];let calls=0;
  const call=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"simple",publicAgent:true,reserve:()=>{},canRequest:()=>true,activity:e=>events.push(e),
   search:async q=>{queries.push(q);return [{url:"https://example.org/metallica",title:"Metallica",content:"Album information.",kind:"preview"}];},requestModel:async args=>{
    calls++;
    if(calls===1)return call("search_web",{query:"Avery personal concert"},"blocked");
    if(calls===2){assert.match(args.history.at(-1).content,/personal pronouns or private context/);return call("search_web",{query:"Avery concert Detroit"},"identity");}
    if(calls===3){assert.match(args.history.at(-1).content,/Rejected private identity/);return call("search_web",{query:"Metallica concert Detroit 2024"},"search");}
    assert.match(args.history.at(-1).content,/Album information/);
    return {content:"I found the album!",toolCalls:[]};
   }});
  assert.deepEqual(queries,["Metallica concert Detroit 2024"]);
  assert.equal(result.answer,"I found the album!");
  assert.ok(events.some(e=>e.title==="Companion tool not completed"&&e.detail.includes("Rejected private identity")));
  assert.doesNotMatch(JSON.stringify(events),/Avery concert Detroit/);
 }finally{store.db.close();}
});

test("native web opt-out excludes web tools and rejects attempts to call them",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="Tell me about the album, don't search the web.";store.append(chat.id,"user",question);
  let calls=0;
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"simple",publicAgent:true,reserve:()=>{},canRequest:()=>true,search:async()=>{throw Error("Must not search");},requestModel:async args=>{
   assert.ok(!args.agentTools.some(t=>["search_web","read_webpage"].includes(t.function.name)));
   if(++calls===1)return {content:"",toolCalls:[{id:"blocked",type:"function",function:{name:"search_web",arguments:'{"query":"Public album"}'}}]};
   assert.match(args.history.at(-1).content,/disabled for this turn/);return {content:"I won't search.",toolCalls:[]};
  }});
  assert.equal(result.answer,"I won't search.");
 }finally{store.db.close();}
});


test("semantic vectors retrieve nonlexical facts and invalidate edited/deleted entries",async()=>{
 const {createSemanticRecall}=await import("../semantic-recall.mjs");
 const store=openStore(":memory:");
 try{
  store.addMemory("The user's former hometown was Alderwick and current town is Brookmere.");
  store.addMemory("The user likes coffee.");
  let batches=[];
  const v=(i)=>Array.from({length:384},(_,j)=>j===i?1:0);
  const lookup=createSemanticRecall(store.db,{available:()=>true,embed:async texts=>{batches.push(texts);return texts.map(t=>v(/coffee/i.test(t)?1:0));}});
  const facts=()=>store.library.execute("snapshot",{}).facts;
  const id=facts().find(f=>f.fact.includes("Brookmere")).id;
  const result=await lookup("Where do I live now?",facts());
  assert.deepEqual(result.ids,[id]);assert.equal(result.indexed,2);
  assert.ok(store.library.context("Where do I live now?","",{modelLed:true,semanticIds:result.ids}).ids.includes(id));
  await lookup("Where did I grow up?",facts());assert.equal(batches[1].length,1);
  store.library.execute("editFact",{id,fact:"The user's hometown was Pineville."});
  await lookup("Where did I grow up?",facts());assert.equal(batches[2].length,2);
  store.removeMemory(id);assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM nas_memory_vectors WHERE memory_id=?").get(id).n,0);
 }finally{store.db.close();}
});

test("assistant assertions cannot automatically become owner memories through a valid quote",async()=>{
 const store=openStore(":memory:");
 try{
  const chat=store.newConversation(),l=store.learning;l.setSettings({user:true,character:false});
  const u=store.append(chat.id,"user","Winterdome's album is fantastic. I think you'd find it interesting.");
  const a=store.append(chat.id,"assistant","Weltendämmerung is a 1997 atmospheric black doom record.");
  l.enqueue(u,a,chat.id);
  await l.processNext(async req=>{
   assert.match(JSON.parse(req.history[0].content).currentAssistant,/not needed/);
   return JSON.stringify({facts:[{action:"save",scope:"long_term",fact:"The user recommends Winterdome's 1997 atmospheric black doom album Weltendämmerung.",category:"interests",tags:[],evidence:"I think you'd find it interesting."}],interests:[],canon:[]});
  },{});
  assert.equal(store.listMemories().length,0);assert.equal(l.getStatus().lastOutcome.reviewQueued,1);
  assert.match(l.getStatus().lastOutcome.entries[0].reason,/assistant-only/);
  const u2=store.append(chat.id,"user","I really enjoy Winterdome's album Weltendämmerung.");
  const a2=store.append(chat.id,"assistant","Nice!");
  l.enqueue(u2,a2,chat.id);
  await l.processNext(async()=>JSON.stringify({facts:[{action:"save",scope:"long_term",fact:"The user enjoys Winterdome's album Weltendämmerung.",category:"interests",tags:[],evidence:u2.content}],interests:[],canon:[]}),{});
  const id=store.listMemories()[0].id;
  assert.match(store.library.context("Winterdome","",{modelLed:true}).text,/Owner source quote/);
  store.library.execute("editFact",{id,fact:"The user likes Winterdome."});
  assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM automatic_memory_sources WHERE memory_kind='user' AND memory_id=?").get(id).n,0);
 }finally{store.db.close();}
});

test("native web tools disappear after the actual operation budget is spent",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="Look up this public album.";store.append(chat.id,"user",question);
  let calls=0,searches=0;
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"simple",publicAgent:true,reserve:()=>{},canRequest:()=>true,search:async()=>{searches++;return [{url:"https://example.org/album",title:"Album",content:"Public album information.",kind:"preview"}];},requestModel:async args=>{
   calls++;
   if(calls<=3){assert.match(args.system,new RegExp((4-calls)+" public web operations remaining"));return {content:"",toolCalls:[{id:"s"+calls,type:"function",function:{name:"search_web",arguments:JSON.stringify({query:"Public album "+calls})}}]};}
   assert.equal(args.agentTools.some(t=>["search_web","read_webpage"].includes(t.function.name)),false);
   assert.match(args.system,/0 public web operations remaining/);
   assert.match(args.history.at(-1).content,/"webOperationsRemaining":0/);
   assert.equal(args.history.at(-1).role,"tool");
   return {content:"I found the album.",toolCalls:[]};
  }});
  assert.equal(calls,4);assert.equal(searches,3);assert.equal(result.answer,"I found the album.");
 }finally{store.db.close();}
});

test("page failure diagnostics distinguish safe categories and do not disclose upstream details",async()=>{
 const {readWeb,publicWebFailure}=await import("../research.mjs");
 assert.equal(publicWebFailure(Object.assign(Error("private token"),{code:"page-http-403"})),"HTTP 403");
 assert.equal(publicWebFailure(Object.assign(Error("secret"),{code:"ECONNRESET"})),"connection reset");
 assert.equal(publicWebFailure(Error("private URL or token")),"network or page reader error");
 await assert.rejects(readWeb("https://example.org",async()=>({type:"text/html",body:"<html><script>nothing</script></html>"})),e=>e.code==="page-empty");
});

test("semantic automatic recall is selective without disabling wider explicit recall",async()=>{
 const {rankSemantic}=await import("../semantic-recall.mjs");
 const v=(score)=>[score,Math.sqrt(1-score*score),...Array(382).fill(0)];
 const rows=[.80,.77,.74,.71,.68,.64,.48].map((score,i)=>({id:i+1,vector:v(score)}));
 assert.deepEqual(rankSemantic(v(1),rows),[1,2,3]);
 assert.deepEqual(rankSemantic(v(1),rows,{explicitRecall:true}),[1,2,3,4,5]);
 assert.deepEqual(rankSemantic(v(1),[{id:1,vector:v(.49)}]),[]);
});

test("native automatic context caps owner candidates but explicit recall preserves broader lexical matches",()=>{
 const store=openStore(":memory:");
 try{
  for(let i=0;i<8;i++)store.addMemory("Lantern project detail "+i);
  const chat=store.newConversation();
  assert.equal(store.library.context("Lantern project",chat.id,{modelLed:true}).ids.length,4);
  assert.equal(store.library.context("Lantern project",chat.id,{modelLed:true,explicitRecall:true}).ids.length,8);
 }finally{store.db.close();}
});

test("native webpage reads accept exact returned URLs and reject unknown, conflicting and sensitive identifiers",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="Find the public release notes.";store.append(chat.id,"user",question);
  const reads=[],events=[];let calls=0;
  const call=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  const first="https://example.org/release",second="https://example.org/notes";
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"strict",publicAgent:true,reserve:()=>{},canRequest:()=>true,activity:e=>events.push(e),
   search:async()=>[first,second,"https://example.org/private?token=private-token"].map(url=>({url,title:"Release",kind:"preview",content:"Preview"})),
   read:async url=>{reads.push(url);return {url,title:"Release",kind:"page",content:"Verified release"};},
   requestModel:async args=>{
    calls++;
    if(calls===1)return call("search_web",{query:"public release notes"},"search");
    if(calls===2)return call("read_webpage",{url:"https://example.org/unlisted"},"unknown");
    if(calls===3){assert.match(args.history.at(-1).content,/URL not among eligible/);return call("read_webpage",{source:1,url:second},"conflict");}
    if(calls===4){assert.match(args.history.at(-1).content,/mismatch/);return call("read_webpage",{url:"https://example.org/private?token=private-token"},"sensitive");}
    if(calls===5){assert.match(args.history.at(-1).content,/URL not among eligible/);return call("read_webpage",{url:first},"exact");}
    if(calls===6){assert.match(args.history.at(-1).content,/Verified release/);return call("read_webpage",{source:2},"number");}
    assert.match(args.history.at(-1).content,/Verified release/);
    return {content:"Release verified.",toolCalls:[]};
   }});
  assert.deepEqual(reads,[first,second]);
  assert.equal(result.answer,"Release verified.");
  assert.equal(events.filter(e=>e.title==="Webpage identifier rejected").length,3);
  assert.doesNotMatch(JSON.stringify(events),/private-token|unlisted/);
 }finally{store.db.close();}
});


test("NAS message retry is idempotent across provider failures, lost replies and stale clients",async()=>{
  const store=openStore(":memory:"),key="0123456789abcdef0123456789abcdef";
  let calls=0,fail=true;
  const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"not-a-real-provider-key"},generate:async({history,onDelta})=>{calls++;assert.equal(history.filter(m=>m.role==="user"&&m.content==="Please answer me").length,1);if(fail)throw new Error("Simulated stream failure");onDelta?.("Recovered");return "Recovered";}});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const c=store.newConversation();
  const send=(body)=>fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"Please answer me",...body})});
  try{
    const first=await send({messageId:"retry-test-user",expectedLastMessageId:null});const failedStream=await first.text();assert.match(failedStream,/: connected/);assert.match(failedStream,/event: error/);
    assert.deepEqual(store.messages(c.id).map(m=>[m.id,m.role]),[["retry-test-user","user"]]);
    assert.equal(store.messages(c.id)[0].inference.outcome,"failed");
    const secondFailure=await send({messageId:"retry-test-user"});assert.match(await secondFailure.text(),/event: error/);
    const retryMetadata=store.messages(c.id)[0].inference;
    assert.equal(retryMetadata.outcome,"failed");assert.equal(retryMetadata.previousAttempts.length,1);
    assert.equal(retryMetadata.previousAttempts[0].outcome,"failed");
    fail=false;
    const recovered=await send({messageId:"retry-test-user"});assert.match(await recovered.text(),/event: done/);
    const saved=store.messages(c.id);assert.equal(saved.length,2);assert.equal(saved[1].content,"Recovered");assert.equal(saved[0].inference,undefined);
    assert.equal(saved[1].inference.previousAttempts.length,2);
    assert.ok(saved[1].inference.previousAttempts.every(attempt=>attempt.outcome==="failed"&&Number.isFinite(attempt.failedAt)));
    const after=calls;
    const repeated=await send({messageId:"retry-test-user",expectedLastMessageId:null});const stream=await repeated.text();assert.match(stream,/event: done/);assert.ok(stream.includes(saved[1].id));assert.equal(calls,after);
    assert.equal((await send({messageId:"retry-test-user",text:"Different text"})).status,409);
    assert.equal((await send({messageId:"stale-new-message",expectedLastMessageId:null})).status,409);
    store.append(c.id,"user","Another device advanced the conversation");
    assert.equal((await send({messageId:"retry-test-user"})).status,409);assert.equal(calls,after);
    const other=store.newConversation();
    const cross=await send({conversationId:other.id,messageId:"retry-test-user",expectedLastMessageId:null});assert.equal(cross.status,409);assert.equal(store.messages(other.id).length,0);
    assert.equal((await send({messageId:"unknown-retry"})).status,409);
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});


test("native agent uses the same authoritative local date in planning and synthesis and exposes valid source handles",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="Are there any upcoming tour dates for Example Band?";store.append(chat.id,"user",question);
  const now=new Date("2026-11-27T02:00:00Z"),old="https://example.org/old-tour",listing="https://example.org/schedule",reads=[];let calls=0;
  const call=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"simple",publicAgent:true,now,reserve:()=>{},canRequest:()=>true,
   search:async(query,recent)=>{assert.equal(recent,true);return [{url:old,title:"2025 tour announcement",kind:"preview",publishedDate:"2025-07-25",content:"November 16 to December 20, 2025."},{url:listing,title:"Current schedule",kind:"preview",content:"Tour listings"}];},
   read:async url=>{reads.push(url);return {url,title:"2025 tour announcement",kind:"page",publishedDate:null,content:"November 16 to December 20, 2025."};},requestModel:async args=>{
    calls++;assert.match(args.system,/Current local calendar date \(YYYY-MM-DD\): 2026-11-26/);assert.match(args.system,/Current UTC time: 2026-11-27T02:00:00.000Z/);assert.match(args.system,/America\/Detroit/);assert.match(args.system,/actual event date or date range/);assert.match(args.system,/Do not start by searching past years/);
    if(calls===1)return call("search_web",{query:"Example Band tour dates 2026 2027",recent:true},"search");
    assert.match(args.system,/Current public source index/);assert.match(args.system,/Do not present expired event dates as upcoming/);
    if(calls===2)return call("read_webpage",{source:99},"bad");
    if(calls===3){const rejected=JSON.parse(args.history.at(-1).content);assert.deepEqual(rejected.availableSources.map(s=>s.source),[1,2]);return call("read_webpage",{source:1},"read");}
    assert.match(args.history.at(-1).content,/"publishedDate":"2025-07-25"/);assert.match(args.system,/"readAttempted":true/);return {content:"The 2025 dates are past; I could not verify upcoming dates.",toolCalls:[]};
   }});
  assert.deepEqual(reads,[old]);assert.equal(calls,4);assert.equal(result.answer,"The 2025 dates are past; I could not verify upcoming dates.");assert.equal(result.researched.sources.find(s=>s.url===old).publishedDate,"2025-07-25");
 }finally{store.db.close();}
});


test("native foundational context preserves several owner pins without replacing topical recall",()=>{
 const store=openStore(":memory:");
 try{
  const pinned=["The user lives in Brookmere.","The user uses a Radeon GPU.","The user speaks German.","The user prefers concise replies.","The user develops websites.","The user works from home."];
  store.library.execute("importFacts",{items:pinned.map(fact=>({fact,category:"profile",tags:[],pinned:true}))});
  for(let i=0;i<6;i++)store.addMemory("Lantern project detail "+i);
  const chat=store.newConversation();
  const result=store.library.context("Lantern project",chat.id,{modelLed:true});
  assert.match(result.text,/Owner-pinned foundational context/);
  for(const fact of pinned)assert.ok(result.text.includes(fact),fact);
  assert.equal(result.ids.length,10);assert.equal(new Set(result.ids).size,10);
  assert.equal(result.auditLines.filter(s=>s.includes("Lantern project detail")).length,4);
  const city=store.library.execute("snapshot",{}).facts.find(f=>f.fact===pinned[0]);
  store.library.execute("pinFact",{id:city.id,pinned:false});
  const unpinned=store.library.context("Lantern project",chat.id,{modelLed:true});
  assert.ok(!unpinned.ids.includes(city.id));assert.ok(!unpinned.text.includes(pinned[0]));
  const recalled=store.library.context("Brookmere",chat.id,{modelLed:true,explicitRecall:true});
  assert.ok(recalled.ids.includes(city.id));
 }finally{store.db.close();}
});

test("native foundational context stays bounded when many long facts are pinned",()=>{
 const store=openStore(":memory:");
 try{
  store.library.execute("importFacts",{items:Array.from({length:12},(_,i)=>({fact:"Owner pin "+i+" "+"z".repeat(440),category:"profile",tags:[],pinned:true}))});
  store.addMemory("Lantern project uses React.");
  const result=store.library.context("Lantern project","",{modelLed:true});
  const foundation=result.text.split("Owner facts (date saved):")[0];
  assert.ok(foundation.length<1300);assert.match(result.text,/Lantern project uses React/);assert.ok(result.ids.length<=7);
 }finally{store.db.close();}
});

test("native agent receives pragmatic context guidance with optional recall and no mandatory extra call",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  store.library.execute("importFacts",{items:[{fact:"The user lives in Brookmere.",category:"profile",tags:[],pinned:true}]});
  const chat=store.newConversation(),question="A band has shows in Brookmere and Alderwick. What do you think?";store.append(chat.id,"user",question);let calls=0;
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"off",publicAgent:true,reserve:()=>{},canRequest:()=>true,requestModel:async args=>{
    calls++;assert.match(args.system,/likely practical purpose/);assert.match(args.system,/without silently narrowing/);assert.match(args.system,/Owner-pinned foundational context/);assert.match(args.system,/lives in Brookmere/);assert.match(args.system,/Keep saved personal context out of public queries/);assert.match(args.system,/If personalization adds no value, simply answer/);assert.match(args.agentTools.find(t=>t.function.name==="recall_memory").function.description,/practical goal/);
    return {content:"Both dates are interesting; Brookmere is especially convenient since you live there.",toolCalls:[]};
  }});
  assert.equal(calls,1);assert.match(result.answer,/Both dates/);
 }finally{store.db.close();}
});

test("native temporal guidance applies even with web research disabled",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="Recommend a good anime from your existing knowledge.";store.append(chat.id,"user",question);let calls=0;
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"nvidia",model:"test",historyChars:32000},mode:"off",publicAgent:true,now:new Date("2026-11-27T12:00:00Z"),reserve:()=>{},canRequest:()=>true,requestModel:async args=>{
    calls++;assert.match(args.system,/2026-11-27/);assert.match(args.system,/Apply the host's current local date to all factual responses/);assert.match(args.system,/even when web research is disabled or unnecessary/);assert.match(args.system,/without adding unsupported time-sensitive labels/);assert.match(args.system,/Public web research is disabled/);
    return {content:"Magical Revolution aired in 2023 and is worth considering.",toolCalls:[]};
  }});
  assert.equal(calls,1);assert.match(result.answer,/2023/);
 }finally{store.db.close();}
});


test("selected memory engine never reads legacy SQLite pins, topical context or embeddings",async()=>{
  const {retrieveNasMemory}=await import("../memory-library.mjs");
  let semantic=0,topical=0;const library={semanticRecall:async()=>{semantic++;return null;},context:(_q,_c,o)=>{if(o?.foundationalOnly)return {text:"pins",ids:[],auditLines:[]};topical++;return {text:"sqlite",ids:[],auditLines:[]};}};
  const args={store:{library},conversationId:"c",question:"hello"};
  for(const scope of ["owner","character","editable"]){
    const primary=await retrieveNasMemory({...args,scope,memoryEngine:async({base,fallback,scope:actual})=>{assert.equal(fallback,undefined);assert.equal(actual,scope==="editable"?"owner":scope);return {...base,engine:"hindsight"};}});
    assert.equal(primary.text,"");assert.equal(semantic,0);assert.equal(topical,0);
  }
  const legacy=await retrieveNasMemory(args);
  assert.equal(legacy.text,"sqlite");assert.equal(semantic,1);assert.equal(topical,1);
});

test("on-demand native agent skips eager retrieval and can explicitly recall",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  let recalls=0,modelCalls=0;
  const c=store.newConversation(),question="I'm looking forward to a quiet evening.";
  store.append(c.id,"user",question);
  store.library.execute("importFacts",{items:[{fact:"Legacy-only pinned detail",category:"profile",tags:[],pinned:true}]});
  const common={store,conversationId:c.id,selected:{provider:"nvidia",model:"test",historyChars:16000},mode:"off",publicAgent:true,retrievalStrategy:"on-demand",reserve:()=>{},canRequest:()=>true,memoryEngine:async({explicitRecall})=>{assert.equal(explicitRecall,true);recalls++;return {text:"Favorite band Cobalt Harbor",ids:[],auditLines:["Favorite band Cobalt Harbor"],engine:"hindsight"};}};
  const casual=await executeNasTurn({...common,question,requestModel:async args=>{assert.doesNotMatch(args.system,/Legacy-only pinned detail/);return {content:"Enjoy the quiet.",toolCalls:[]};}});
  assert.equal(casual.memory.engine,"on-demand");assert.equal(recalls,0);
  const ask="What is my favorite band?";store.append(c.id,"user",ask);
  const answer=await executeNasTurn({...common,question:ask,requestModel:async args=>++modelCalls===1?{content:"",toolCalls:[{id:"recall",type:"function",function:{name:"recall_memory",arguments:JSON.stringify({query:"favorite band"})}}]}:{content:"Cobalt Harbor.",toolCalls:[]}});
  assert.equal(recalls,1);assert.equal(modelCalls,2);assert.equal(answer.memory.engine,"hindsight");assert.match(answer.answer,/Cobalt Harbor/);
 }finally{store.db.close();}
});

test("Arli native tool payload, one-generation guard and sequential follow-up",async()=>{
 const config={provider:"arli",model:"Qwen3.8-27B",key:"synthetic-arli-key"};
 const tool={type:"function",function:{name:"recall_memory",parameters:{type:"object"}}};
 const call={id:"call_arli",type:"function",function:{name:"recall_memory",arguments:'{"query":"favorite band"}'}};
 let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
 const base={config,system:"Test",history:[{role:"user",content:"Favorite band?"}],agentTools:[tool]};
 const first=generateReply({...base,fetchImpl:async(url,opts)=>{
  assert.equal(url,"https://api.arliai.com/v1/chat/completions");
  const body=JSON.parse(opts.body);assert.equal(body.n,1);assert.equal(body.parallel_tool_calls,false);assert.equal(body.hide_thinking,true);assert.equal(body.include_reasoning,false);assert.equal(body.stream,false);assert.equal(body.max_completion_tokens,4096);assert.equal(body.tool_choice,"auto");entered();await gate;
  return Response.json({choices:[{finish_reason:"tool_calls",message:{tool_calls:[call]}}]});
 }});
 await started;
 try{await assert.rejects(generateReply({...base,fetchImpl:async()=>{throw Error("must not dispatch")}}),e=>e.code==="arli-request-in-flight");}
 finally{release();}
 const result=await first;assert.equal(result.toolCalls[0].id,call.id);
 const second=await generateReply({...base,history:[...base.history,{role:"assistant",content:null,tool_calls:result.toolCalls},{role:"tool",tool_call_id:call.id,content:"Cobalt Harbor"}],fetchImpl:async(_url,opts)=>{
  assert.equal(JSON.parse(opts.body).messages.at(-1).tool_call_id,call.id);
  return Response.json({choices:[{finish_reason:"stop",message:{content:"Cobalt Harbor"}}]});
 }});
 assert.equal(second.content,"Cobalt Harbor");
 await assert.rejects(generateReply({...base,fetchImpl:async()=>new Response("private", {status:429})}),e=>e.upstreamStatus===429);
 assert.equal((await generateReply({...base,fetchImpl:async()=>Response.json({choices:[{finish_reason:"stop",message:{content:"Recovered"}}]})})).content,"Recovered");
});
test("Arli account model discovery and unlimited sequential quota",async()=>{
 const store=openStore(":memory:");
 try{
  const models=providerSettings({db:store.db,fetchImpl:async(url,opts)=>{
   assert.equal(url,"https://api.arliai.com/v1/models");assert.equal(opts.headers.Authorization,"Bearer synthetic-arli-key");
   return Response.json({data:[{id:"Qwen3.8-27B"},{id:"Other-Model"},{id:"synthetic-arli-key"},{id:"invalid model"}]});
  }});
  models.save({provider:"arli",model:"Qwen3.8-27B",apiKey:"synthetic-arli-key",select:true});
  const view=await models.refreshArliModels();assert.equal(view.provider,"arli");
  assert.deepEqual(view.providers.find(p=>p.provider==="arli").models,["Qwen3.8-27B","Other-Model"]);
  assert.ok(!JSON.stringify(view).includes("synthetic-arli-key"));
  assert.equal(models.configFor("arli","Other-Model").model,"Other-Model");
  for(let i=0;i<40;i++)models.reserve("arli");
  assert.equal(models.quota("arli").minuteLimit,null);assert.equal(models.quota("arli").remainingMinute,null);assert.equal(models.available("arli",3),true);
  models.cooldown("arli");assert.equal(models.available("arli"),false);
 }finally{store.db.close();}
});

test("native streamed tool deltas assemble without showing reasoning, and complete text streams once",async()=>{
 const config={provider:"arli",model:"DeepSeek-V4.1-Flash-1017",key:"synthetic-arli-secret"},agentTools=[{type:"function",function:{name:"recall_memory",parameters:{type:"object"}}}];
 const packet=(delta,finish_reason=null)=>({choices:[{delta,finish_reason}]});
 const stream=(events)=>new Response(events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join("")+"data: [DONE]\n\n",{headers:{"content-type":"text/event-stream"}});
 let text=[],tools=0,first=0,usage;
 const answer=await generateReply({config,system:"Test",history:[{role:"user",content:"Hello"}],agentTools,agentStream:true,onAgentText:v=>text.push(v),onFirstOutput:()=>first++,onUsage:v=>usage=v,fetchImpl:async(_url,opts)=>{
   const body=JSON.parse(opts.body);assert.equal(body.stream,true);assert.equal(body.stream_options.include_usage,true);assert.equal(body.parallel_tool_calls,false);
   return stream([packet({reasoning_content:"private reasoning"}),packet({content:"Hello "}),packet({content:"there!"},"stop"),{choices:[],usage:{prompt_tokens:20,completion_tokens:9,completion_tokens_details:{reasoning_tokens:2}}}]);
 }});
 assert.deepEqual(text,["Hello ","Hello there!"]);assert.deepEqual(answer,{content:"Hello there!",toolCalls:[]});assert.equal(first,1);assert.equal(usage.outputTokens,9);
 text=[];first=0;
 const calls=await generateReply({config,system:"Test",history:[],agentTools,agentStream:true,onAgentText:v=>text.push(v),onAgentTools:()=>tools++,onFirstOutput:()=>first++,fetchImpl:async()=>stream([
  packet({tool_calls:[{index:0,id:"call_1",type:"function",function:{name:"recall_memory",arguments:'{"query":'}}]}),
  packet({tool_calls:[{index:0,function:{arguments:'"music"}'}}]}),
  packet({content:"not an answer"},"tool_calls")
 ])});
 assert.deepEqual(text,[]);assert.equal(tools,1);assert.equal(first,1);assert.deepEqual(calls.toolCalls,[{id:"call_1",type:"function",function:{name:"recall_memory",arguments:'{"query":"music"}'}}]);
 await assert.rejects(generateReply({config,system:"Test",history:[],agentTools,agentStream:true,fetchImpl:async()=>new Response("data: "+JSON.stringify(packet({tool_calls:[{index:0,id:"call_1",function:{name:"recall_memory",arguments:"{"}}]}))+"\n\n",{headers:{"content-type":"text/event-stream"}})}),e=>e.code==="incomplete-stream");
});
test("performance groups historical call and turn durations without prompt content",async()=>{
 const {performanceReport,timingDistribution}=await import("../performance.mjs");
 const store=openStore(":memory:");
 try{
  const time=Date.now(),models=providerSettings({db:store.db,now:()=>time});
  models.recordUsage({provider:"arli",model:"deepseek",source:"chat",startedAt:time-10000,usage:{inputTokens:100},failed:false,headersMs:200,firstOutputMs:300,actualModel:"deepseek",kind:"agent",streamed:true});
  models.recordUsage({provider:"arli",model:"deepseek",source:"memory",startedAt:time-3000,usage:{},failed:false});
  models.recordUsage({provider:"arli",model:"deepseek",source:"chat",startedAt:time-500,usage:{},failed:true});
  const chat=store.newConversation();store.append(chat.id,"user","private sample text");
  store.append(chat.id,"assistant","private answer",{provider:"arli",requestedModel:"deepseek",actualModel:"deepseek",outcome:"completed",timing:{mode:"simple",totalMs:13000,firstTextMs:400,stages:[{stage:"agent",elapsedMs:5000,success:true},{stage:"agent",elapsedMs:6000,success:true}]}});
  const report=performanceReport(store.db,{days:7,now:time+10000}),g=report.groups.find(g=>g.provider==="arli");
  assert.equal(g.calls,3);assert.equal(g.failedCalls,1);assert.equal(g.turns,1);
  assert.equal(g.metrics["Call / chat"].mean,10000);assert.equal(g.metrics["Call / chat (failed)"].mean,500);
  assert.equal(g.metrics["Call / memory"].mean,3000);assert.equal(g.metrics["First provider output / chat"].mean,300);
  assert.equal(g.metrics["First visible text / chat"].mean,400);assert.equal(g.metrics["Stage / chat / agent"].mean,11000);
  assert.equal(g.metrics["Turn / chat"].p95,13000);assert.ok(!JSON.stringify(report).includes("private sample"));assert.ok(!JSON.stringify(report).includes("private answer"));
  assert.equal(timingDistribution([null,10,20,100]).p95,100);assert.equal(timingDistribution([null]).count,0);
 }finally{store.db.close();}
});

test("native streaming clears superseded provisional text and never displays tool arguments or split credentials",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="What is my favorite band?";store.append(chat.id,"user",question);
  let calls=0,recalls=0;const previews=[],deltas=[];
  const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"arli",model:"test",key:"synthetic-arli-secret",historyChars:16000},mode:"off",publicAgent:true,retrievalStrategy:"on-demand",streamNative:true,onPreview:v=>previews.push(v),onDelta:v=>deltas.push(v),reserve:()=>{},canRequest:()=>true,memoryEngine:async()=>{recalls++;return {text:"Favorite band Cobalt Harbor",ids:[],auditLines:[],engine:"hindsight"};},
  requestModel:async args=>{
   assert.equal(args.agentStream,true);
   if(++calls===1){args.onAgentText("Let me remember ");args.onAgentTools();return {content:"Let me remember",toolCalls:[{id:"recall",type:"function",function:{name:"recall_memory",arguments:'{"query":"favorite band"}'}}]};}
   assert.match(args.history.at(-1).content,/Cobalt Harbor/);
   args.onAgentText("Your favorite band is Cobalt Harbor. synthetic-arli-");
   args.onAgentText("Your favorite band is Cobalt Harbor. synthetic-arli-secret ");
   return {content:"Your favorite band is Cobalt Harbor.",toolCalls:[]};
  }});
  assert.equal(recalls,1);assert.equal(calls,2);assert.equal(previews[0],"Let me remember ");assert.equal(previews[1],"");
  assert.equal(previews.at(-1),result.answer);assert.deepEqual(deltas,[]);
  assert.ok(!JSON.stringify(previews).includes("synthetic-arli-"));
  assert.ok(!JSON.stringify(previews).includes('"query"'));
 }finally{store.db.close();}
});

test("authenticated stop aborts matching chat and releases model selection",async()=>{
 const store=openStore(":memory:"),key="0123456789abcdef0123456789abcdef";
 const models=providerSettings({db:store.db,env:{NVIDIA_API_KEY:"synthetic-nvidia-key",ARLIAI_API_KEY:"synthetic-arli-key"}});
 let entered;const started=new Promise(r=>entered=r);let calls=0;
 const server=makeServer({store,key,models,generate:async args=>{
  if(++calls===1){entered();await new Promise((_,reject)=>{if(args.signal.aborted)reject(args.signal.reason);else args.signal.addEventListener("abort",()=>reject(args.signal.reason),{once:true});});}
  assert.equal(args.history.at(-1).content,"Hello"); // An explicit retry still sees the active cancelled message.
  assert.equal(args.history.filter(m=>m.role==="user"&&m.content==="Hello").length,1);
  args.onDelta("Recovered");return "Recovered";
 }});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"},chat=store.newConversation();
 const post=(path,body,method="POST")=>fetch(base+path,{method,headers,body:JSON.stringify(body)});
 let pending,opId;
 try{
  pending=post("/api/chat",{conversationId:chat.id,text:"Hello",messageId:"stop-test",expectedLastMessageId:null}).then(r=>r.text());
  await Promise.race([started,pending.then(()=>{throw Error("Unexpected completion");})]);
  const ops=await (await fetch(base+"/api/operations",{headers})).json();opId=ops.activeChat?.id;assert.equal(ops.busy,true);assert.ok(opId);
  assert.equal((await post("/api/chat/stop",{id:"wrong"})).status,409);
  assert.equal((await fetch(base+"/api/chat/stop",{method:"POST",body:"{}"})).status,401);
  assert.equal((await post("/api/models",{provider:"arli",select:true},"PUT")).status,409);
  assert.equal((await post("/api/chat/stop",{id:opId})).status,200);
  assert.match(await pending,/Reply stopped/);
  const after=await (await fetch(base+"/api/operations",{headers})).json();assert.equal(after.busy,false);assert.equal(after.activeChat,null);
  assert.equal(store.messages(chat.id).length,1);assert.equal(store.messages(chat.id)[0].inference.errorCode,"cancelled");
  assert.equal((await post("/api/models",{provider:"arli",select:true},"PUT")).status,200);
  assert.match(await (await post("/api/chat",{conversationId:chat.id,text:"Hello",messageId:"stop-test"})).text(),/event: done/);
  assert.equal(calls,2);
 }finally{if(opId)await post("/api/chat/stop",{id:opId}).catch(()=>{});if(pending)await pending.catch(()=>{});await new Promise(r=>server.close(r));store.db.close();}
});


test("new chat turn excludes a stopped request but retains it in saved history",async()=>{
 const store=openStore(":memory:"),key="0123456789abcdef0123456789abcdef",chat=store.newConversation();
 const captured=[];
 const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"not-a-real-provider-key"},generate:async({history,onDelta})=>{
  captured.push(history);
  onDelta("New reply");return "New reply";
 }});
 const first=store.append(chat.id,"user","Earlier question");
 store.append(chat.id,"assistant","Earlier reply");
 const stopped=store.append(chat.id,"user","Abandoned request");
 store.recordInference(stopped.id,{outcome:"failed",errorCode:"cancelled"});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 try{
  const response=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:chat.id,text:"New question",messageId:"new-after-stop",expectedLastMessageId:stopped.id})});
  assert.match(await response.text(),/event: done/);
  assert.ok(captured.length>0);
  for(const history of captured)assert.ok(!history.some(m=>m.content==="Abandoned request"));
  const final=captured.at(-1);
  assert.ok(final.some(m=>m.content===first.content));
  assert.equal(final.at(-1).content,"New question");
  const saved=store.messages(chat.id);
  assert.equal(saved.find(m=>m.id===stopped.id).inference.errorCode,"cancelled");
  assert.equal(saved.at(-1).content,"New reply");
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});


test("private Radiance agent excludes cancelled instructions on a new turn",async()=>{
 const {executeNasTurn}=await import("../turn.mjs"),store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="New question";
  const stopped=store.append(chat.id,"user","Abandoned request");
  store.recordInference(stopped.id,{outcome:"failed",errorCode:"cancelled"});
  store.append(chat.id,"user",question);
  let calls=0;
  const result=await executeNasTurn({store,conversationId:chat.id,question,mode:"off",
    selected:{provider:"custom",localInference:true,localEngine:"radiance",model:"test",historyChars:32000},
    foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),dungeonFiles:()=>assert.fail("Unexpected tool"),
    runtime:{memoryMode:"obsidian"},reserve:()=>{},canRequest:()=>true,requestModel:async args=>{
      calls++;
      assert.deepEqual(args.history,[{role:"user",content:question}]);
      return {content:"New reply.",toolCalls:[]};
    }});
  assert.equal(calls,1);assert.equal(result.answer,"New reply.");
  assert.equal(store.messages(chat.id)[0].inference.errorCode,"cancelled");
 }finally{store.db.close();}
});


test("NAS model catalog keeps exact IDs, deduplicates and searches readable names",async()=>{
 const {filterModels,readableModelName,modelChoiceKey}=await import("../../src/web/nas-model-catalog.ts");
 const entries=[{provider:"arli",models:["DeepSeek-V4.1-Flash-1017","Gemma-4-31B-Artemis-31B-v1.2","Gemma-4-31B-Artemis-v1.1","Gemma-4-31B-Artemis-v1.1"]},{provider:"nvidia",models:["nvidia/nemotron-3-ultra-550b-a55b"]}];
 assert.equal(readableModelName("nvidia/nemotron-3-ultra-550b-a55b"),"nemotron 3 ultra 550b a55b");
 assert.equal(readableModelName("Gemma-4-31B-Artemis-31B-v1.2"),"Gemma 4 31B Artemis 31B v1.2");
 const results=filterModels(entries,"arli","gemma artemis");
 assert.equal(results.length,2);assert.ok(results.every(r=>r.provider==="arli"));
 assert.equal(filterModels(entries,"all","deepseek flash")[0].model,"DeepSeek-V4.1-Flash-1017");
 assert.equal(filterModels(entries,"all","deepseekv41flash")[0].model,"DeepSeek-V4.1-Flash-1017");
 assert.equal(filterModels(entries,"nvidia","gemma").length,0);
 const current={provider:"arli",model:"Gemma-4-31B-Artemis-v1.1"};
 assert.equal(modelChoiceKey(filterModels(entries,"all","",current)[0]),modelChoiceKey(current));
});


test("explicit Groq extraction uses its own model and does not block Arli chat",async()=>{
  const store=openStore(":memory:"),key="12345678901234567890123456789012";
  const models=providerSettings({db:store.db,env:{MIKAN_PROVIDER:"arli",ARLIAI_API_KEY:"synthetic-arli-secret",GROQ_API_KEY:"synthetic-groq-secret"}});
  const chat=store.newConversation(),user=store.append(chat.id,"user","I love pears."),assistant=store.append(chat.id,"assistant","Pears are excellent.");
  assert.equal(store.learning.settings().extractionProvider,"active");
  store.learning.setSettings({user:true,character:false,extractionProvider:"groq"});
  store.learning.setSettings({user:true,character:false});
  assert.equal(store.learning.settings().extractionProvider,"groq");
  assert.throws(()=>store.learning.setSettings({user:false,character:false,extractionProvider:"unknown"}));
  assert.equal(store.learning.settings().user,true);
  store.learning.enqueue(user,assistant,chat.id);
  let begin,release,memoryActive=false,chatDuringMemory=false,workerConfig;
  const started=new Promise(resolve=>{begin=resolve;});
  const held=new Promise(resolve=>{release=resolve;});
  const server=makeServer({store,key,models,memoryIdleMs:20,memoryPollMs:5,
    generate:async args=>{
      if(args.system.startsWith("You are Mikan's memory decision engine")){
        workerConfig=args.config;memoryActive=true;begin();
        await held;memoryActive=false;
        return '{"facts":[],"interests":[],"canon":[]}';
      }
      assert.equal(args.config.provider,"arli");
      chatDuringMemory=memoryActive;args.onDelta("I'm here.");return "I'm here.";
    }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  let timer;
  try{
    await Promise.race([started,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Memory worker did not start")),3000);})]);clearTimeout(timer);
    assert.equal(workerConfig.provider,"groq");assert.equal(workerConfig.model,"openai/gpt-oss-20b");assert.equal(workerConfig.reasoningEffort,"low");
    assert.equal(models.active().provider,"arli");
    const response=await fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:chat.id,text:"Hi again"}),signal:AbortSignal.timeout(3000)});
    assert.equal(response.status,200);assert.match(await response.text(),/I'm here/);
    assert.equal(chatDuringMemory,true);
    release();
    for(let i=0;i<100&&store.learning.isRunning();i++)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(store.learning.isRunning(),false);
    assert.equal(store.db.prepare("SELECT status FROM nas_learning_jobs WHERE assistant_id=?").get(assistant.id).status,"done");
    assert.equal(models.quota("groq").requestsLastMinute,1);
  }finally{clearTimeout(timer);release();await new Promise(resolve=>server.close(resolve));for(let i=0;i<100&&store.learning.isRunning();i++)await new Promise(resolve=>setTimeout(resolve,5));store.db.close();}
});

test("Groq learning quota rejection preserves the job for bounded retries",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),user=store.append(chat.id,"user","I love pears."),assistant=store.append(chat.id,"assistant","Pears are excellent.");
    store.learning.setSettings({user:true,character:false,extractionProvider:"groq"});store.learning.enqueue(user,assistant,chat.id);
    const generate=async()=>{throw Object.assign(Error("quota"),{upstreamStatus:429});};
    const config={provider:"groq",model:"openai/gpt-oss-20b"};
    await store.learning.processNext(generate,config);
    assert.equal(store.learning.getStatus().queued,1);assert.equal(store.learning.getStatus().failed,0);
    assert.ok(store.learning.diagnostics(chat.id).some(e=>e.kind==="deferred"));
    await store.learning.processNext(generate,config);
    assert.equal(store.learning.getStatus().queued,1);
    await store.learning.processNext(generate,config);
    assert.equal(store.learning.getStatus().queued,0);assert.equal(store.learning.getStatus().failed,1);
    assert.equal(store.listMemories().length,0);
  }finally{store.db.close();}
});


test("custom API settings persist endpoint, catalog and scoped credentials without exposing secrets",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-custom-")),store=openStore(join(root,"db.sqlite3"));
  try{
    const file=join(root,"providers.json"),key="synthetic-custom-secret";
    let count=0;
    const models=providerSettings({db:store.db,file,env:{NVIDIA_API_KEY:"synthetic-nvidia-secret"},fetchImpl:async(url,opts)=>{
      count++;assert.equal(url,"https://api.example.com/v1/models");assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Bearer "+key);
      return Response.json({data:[{id:"vendor/model-a"},{id:"vendor/model-b"},{id:key},{id:"invalid model"}]});
    }});
    for(const baseUrl of ["http://api.example.com/v1","https://localhost/v1","https://127.0.0.1/v1","https://[::1]/v1","https://user:pass@api.example.com/v1","https://api.example.com/v1?key=secret","https://api.example.com/v1/chat/completions"])assert.throws(()=>models.save({provider:"custom",baseUrl,apiKey:key}),/HTTPS API base/);
    models.save({provider:"custom",baseUrl:"https://api.example.com/v1/",apiKey:key});
    assert.equal(models.active().provider,"nvidia");
    const view=await models.refreshCustomModels();assert.equal(count,1);
    assert.deepEqual(view.providers.find(p=>p.provider==="custom").models,["vendor/model-a","vendor/model-b"]);
    assert.ok(!JSON.stringify(view).includes(key));
    models.save({provider:"custom",model:"vendor/model-b",select:true,customNativeTools:false});
    assert.equal(models.active().baseUrl,"https://api.example.com/v1");
    assert.equal(models.active().customNativeTools,false);
    assert.equal(models.active().key,key);assert.equal(models.quota("custom").minuteLimit,null);
    const reopened=providerSettings({db:store.db,file});assert.equal(reopened.active().model,"vendor/model-b");
    assert.ok(reopened.view().providers.find(p=>p.provider==="custom").models.includes("vendor/model-a"));
    assert.throws(()=>reopened.save({provider:"custom",baseUrl:"https://other.example.com/v1"}),/new API key/);
    reopened.save({provider:"custom",baseUrl:"https://other.example.com/v1",apiKey:"synthetic-new-secret",model:"vendor/new"});
    assert.deepEqual(reopened.view().providers.find(p=>p.provider==="custom").models,["vendor/new"]);
    assert.equal(reopened.active().key,"synthetic-new-secret");
  }finally{store.db.close();rmSync(root,{recursive:true,force:true});}
});

test("custom API reuses the standard chat, stream and native tool transport",async()=>{
  const config={provider:"custom",model:"vendor/model-a",key:"synthetic-custom-secret",baseUrl:"https://api.example.com/v1",customNativeTools:true};
  const check=(url,opts)=>{assert.equal(url,"https://api.example.com/v1/chat/completions");assert.equal(opts.headers.Authorization,"Bearer "+config.key);assert.equal(opts.redirect,"error");return JSON.parse(opts.body);};
  const streamed=await generateReply({config,system:"test",history:[{role:"user",content:"Hi"}],fetchImpl:async(url,opts)=>{
    const body=check(url,opts);assert.equal(body.model,config.model);assert.equal(body.stream,true);assert.ok(!("reasoning_effort" in body));
    return new Response('data: {"choices":[{"delta":{"content":"Hello"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
  }});
  assert.equal(streamed,"Hello");
  const tool={type:"function",function:{name:"recall_memory",parameters:{type:"object"}}};
  const call={id:"call_1",type:"function",function:{name:"recall_memory",arguments:'{"query":"favorite band"}'}};
  const result=await generateReply({config,system:"test",history:[{role:"user",content:"Hi"}],agentTools:[tool],fetchImpl:async(url,opts)=>{
    const body=check(url,opts);assert.equal(body.stream,false);assert.deepEqual(body.tools,[tool]);
    return Response.json({model:config.model,choices:[{finish_reason:"tool_calls",message:{content:null,tool_calls:[call]}}]});
  }});
  assert.deepEqual(result.toolCalls,[call]);
  await assert.rejects(()=>generateReply({config:{...config,customNativeTools:false},system:"test",history:[],agentTools:[tool],fetchImpl:async()=>{throw Error("unexpected fetch");}}),/agent-provider-not-supported/);
  const buffered=await generateReply({config,system:"test",history:[],fetchImpl:async()=>Response.json({choices:[{finish_reason:"stop",message:{content:"Buffered"}}]})});
  assert.equal(buffered,"Buffered");
});

test("memory failure diagnostics distinguish quota, transport timeout and unknown failures without retaining upstream text",async()=>{
  const {failureDiagnostic}=await import("../providers.mjs");
  const config={provider:"groq",model:"openai/gpt-oss-20b",key:"synthetic-groq-secret"};
  let failure;
  try{await generateReply({config,system:"test",history:[],fetchImpl:async()=>Response.json({error:{code:"rate_limit_exceeded",message:"private message synthetic-groq-secret"}},{status:429})});}catch(e){failure=e;}
  assert.ok(failure);
  assert.deepEqual(failureDiagnostic(failure),{kind:"rate-limit",httpStatus:429,code:"rate_limit_exceeded"});
  assert.equal(failureDiagnostic(new DOMException("private","TimeoutError"),{timeoutMs:120000}).kind,"timeout");
  assert.equal(failureDiagnostic(Object.assign(new TypeError("private"),{cause:{code:"ECONNREFUSED"}})).code,"ECONNREFUSED");
  assert.equal(failureDiagnostic(Object.assign(Error("private"),{code:"secret-unrecognized-code"})).code,null);
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),user=store.append(chat.id,"user","I love pears."),assistant=store.append(chat.id,"assistant","Pears are excellent.");
    store.learning.setSettings({user:true,character:false,extractionProvider:"groq"});store.learning.enqueue(user,assistant,chat.id);
    await store.learning.processNext(async()=>{throw failure;},config);
    const last=store.learning.getStatus().lastFailure;
    assert.equal(last.diagnostic.kind,"rate-limit");assert.equal(last.diagnostic.attempt,1);assert.ok(last.diagnostic.inputChars>0);
    assert.equal(store.learning.getStatus().queued,1);
    assert.ok(!JSON.stringify(last).includes(config.key));assert.ok(!JSON.stringify(last).includes("private message"));
  }finally{store.db.close();}
});

test("private memory diagnostics export includes both stores without exporting chat transcripts or credentials",async()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-memory-export-")),store=openStore(join(root,"db.sqlite3"));
  const key="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const {createHindsight,createHindsightClient}=await import("../hindsight.mjs");
  const client=createHindsightClient({fetcher:async(url,opts)=>{
    assert.equal(opts.method,"GET");assert.match(String(url),/memories\/list\?limit=100&offset=0$/);
    return Response.json({items:[{id:"test-hindsight",text:"Hindsight fact",document_id:"doc-1"}],total:1});
  }});
  const hindsight=createHindsight({db:store.db,client});
  const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"not-a-real-provider-key"},hindsight,generate:async()=>{throw Error("unexpected inference");}});
  try{
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const chat=store.newConversation();store.append(chat.id,"user","Excluded full transcript");
    store.library.execute("addFact",{fact:"Exported SQLite fact"});
    const url="http://127.0.0.1:"+server.address().port+"/api/diagnostics/memory-export";
    assert.equal((await fetch(url)).status,401);
    const response=await fetch(url,{headers:{Authorization:"Bearer "+key}});
    assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"no-store");
    const data=await response.json();
    assert.equal(data.schema,"mikan-memory-diagnostics");
    assert.ok(data.sqlite.library.facts.some(f=>f.fact==="Exported SQLite fact"));
    assert.equal(data.hindsight.banks[0].status,"complete");assert.equal(data.hindsight.banks[0].items[0].text,"Hindsight fact");
    const serialized=JSON.stringify(data);assert.ok(!serialized.includes("Excluded full transcript"));assert.ok(!serialized.includes(key));assert.ok(!serialized.includes("not-a-real-provider-key"));
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();rmSync(root,{recursive:true,force:true});}
});

// Mirrors the installed Android wrapper's validExportFilename restriction.
test("memory diagnostics uses the existing Android JSON export filename allowlist",async()=>{
  const {memoryDiagnosticsFilename,saveNasJson}=await import("../../src/web/nas-json-export.ts");
  const filename=memoryDiagnosticsFilename(new Date("2026-11-28T23:00:00Z"));
  assert.match(filename,/^mikan-nas-(chat|brain)-[A-Za-z0-9_-]{1,100}\.json$/);
  const previous=globalThis.window;let received;
  try{
    globalThis.window={MikanJsonExport:{postMessage:message=>{received=JSON.parse(message);}}};
    assert.equal(saveNasJson(filename,{schema:"mikan-memory-diagnostics"}),"native");
    assert.equal(received.filename,filename);assert.equal(JSON.parse(received.text).schema,"mikan-memory-diagnostics");
  }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});

test("memory diagnostics preparation keeps collection separate from native save",async()=>{
  const {prepareMemoryDiagnostics,saveNasJsonText,hasNativeJsonExport}=await import("../../src/web/nas-json-export.ts");
  const value={schema:"mikan-memory-diagnostics",build:{commit:"test-commit"},sqlite:{facts:["Test ä 🐈"]}};
  const prepared=prepareMemoryDiagnostics(value);
  assert.deepEqual(JSON.parse(prepared.text),value);
  assert.equal(prepared.bytes,Buffer.byteLength(prepared.text,"utf8"));
  assert.equal(prepared.commit,"test-commit");
  assert.throws(()=>prepareMemoryDiagnostics({error:"not a snapshot"}),/Unexpected memory diagnostics response/);
  const previous=globalThis.window;let received;
  try{
    globalThis.window={};
    assert.equal(hasNativeJsonExport(),false);
    globalThis.window={MikanJsonExport:{postMessage:message=>{received=JSON.parse(message);}}};
    assert.equal(hasNativeJsonExport(),true);
    assert.equal(received,undefined);
    assert.equal(saveNasJsonText(prepared.filename,prepared.text),"native");
    assert.equal(received.text,prepared.text);
  }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});

test("memory diagnostics works with production provider manager and both Hindsight backends without legacy config",async()=>{
  const store=openStore(":memory:");
  const key="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const providerKey="synthetic-provider-key-without-standard-prefix";
  const models=providerSettings({db:store.db,initial:{provider:"nvidia",model:"test",key:providerKey}});
  const {createHindsightRouter,createHindsightClient}=await import("../hindsight.mjs");
  const legacyClient=createHindsightClient({fetcher:async()=>Response.json({items:[{id:"legacy-fact",text:"Legacy memory"}],total:1})});
  const localClient=createHindsightClient({fetcher:async()=>{throw new TypeError("private network error");}});
  const hindsight=createHindsightRouter({db:store.db,legacyClient,localClient});
  // Mirror startServer(): models and router injected, no config property.
  const server=makeServer({store,key,models,hindsight,generate:async()=>{throw Error("unexpected inference");}});
  try{
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    store.library.execute("addFact",{fact:"Production export regression"});
    const chat=store.newConversation();
    const message=store.append(chat.id,"user","Example");
    store.learning.recordSearch(chat.id,message.id,{title:"Test",detail:"",lines:[providerKey,key]});
    const response=await fetch("http://127.0.0.1:"+server.address().port+"/api/diagnostics/memory-export",{headers:{Authorization:"Bearer "+key}});
    assert.equal(response.status,200);
    const data=await response.json();
    assert.ok(data.sqlite.library.facts.some(f=>f.fact==="Production export regression"));
    assert.equal(data.hindsight.backends.legacy.banks[0].status,"complete");
    assert.equal(data.hindsight.backends.local.banks[0].status,"unavailable");
    const serialized=JSON.stringify(data);
    assert.ok(!serialized.includes(key));assert.ok(!serialized.includes(providerKey));assert.ok(!serialized.includes("private network error"));
    assert.ok(serialized.includes("[credential removed]"));
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});

test("selected Hindsight engine exposes only its native bank, pauses legacy learning and preserves rollback",async()=>{
  const store=openStore(":memory:"),key="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
  const {createHindsightRouter}=await import("../hindsight.mjs");
  const calls=[];
  const client={health:async()=>({status:"healthy",database:"connected"}),recall:async(bank)=>({results:[{id:"memory-1",type:"world",text:"Native memory"}]}),
    listMemories:async(bank,opts)=>{calls.push({bank,...opts});return {items:[{id:"memory-1",fact_type:"world",text:"Native memory"}],total:1};},
    getMemory:async(bank,id)=>({id,fact_type:"world",text:"Native memory"}),curationSupported:async()=>true,curate:async(bank,id,body)=>{calls.push({bank,id,body});}};
  const hindsight=createHindsightRouter({db:store.db,legacyClient:client,localClient:client});
  const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"synthetic-provider-key"},hindsight,memoryIdleMs:99999999,generate:async({onDelta,system})=>{assert.doesNotMatch(system,/Legacy only fact/);onDelta("My favorite color is orange.");return "My favorite color is orange.";}});
  const headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  try{
    await new Promise(r=>server.listen(0,"127.0.0.1",r));
    const base="http://127.0.0.1:"+server.address().port+"/api/";
    const req=(path,method="GET",body)=>fetch(base+path,{headers,method,...(body===undefined?{}:{body:JSON.stringify(body)})});
    store.library.execute("addFact",{fact:"Legacy only fact"});
    store.learning.setSettings({user:true,character:true});
    const old=store.newConversation(),u=store.append(old.id,"user","I enjoy jazz."),v=store.append(old.id,"assistant","Nice.");
    store.learning.enqueue(u,v,old.id);
    const prefs={backend:"local",mode:"hindsight",capture:true,captureCharacter:true,dreams:false,dailyBatches:5,dailyDreams:0};
    assert.equal((await req("hindsight","PUT",prefs)).status,200);
    assert.equal((await (await req("status")).json()).memoryEngine,"hindsight");
    const library="hindsight/library?backend=local&scope=character";
    assert.equal((await fetch(base+library)).status,401);
    assert.equal((await req("hindsight/library?backend=legacy")).status,409);
    assert.equal((await req("hindsight/library?backend=local&scope=arbitrary")).status,400);
    assert.equal((await req("hindsight/library?backend=local&limit=1000")).status,400);
    const page=await (await req(library+"&q=orange&type=world&limit=25")).json();
    assert.equal(page.total,1);assert.equal(page.items[0].text,"Native memory");assert.equal(calls[0].bank,"mikan-experimental-character");assert.equal(calls[0].q,"orange");
    assert.equal((await req(library+"&id=memory-1","PATCH",{action:"invalidate"})).status,400);
    assert.equal((await req(library+"&id=memory-1","PATCH",{action:"invalidate",confirm:true})).status,200);
    assert.equal(calls.at(-1).body.state,"invalidated");
    assert.equal((await req("library","POST",{action:"addFact",args:{fact:"Should not be written"}})).status,409);
    assert.equal((await req("learning","PUT",{user:false,character:false})).status,409);
    const chat=store.newConversation();const response=await req("chat","POST",{conversationId:chat.id,text:"What's your favorite color?"});assert.equal(response.status,200);assert.match(await response.text(),/event: done/);
    assert.equal(store.learning.getStatus().queued,1);
    assert.equal(hindsight.status().queued,2);
    assert.equal((await req("hindsight","PUT",{...prefs,mode:"sqlite"})).status,200);
    assert.equal((await (await req("status")).json()).memoryEngine,"sqlite");
    assert.equal((await req(library)).status,409);
    assert.equal(hindsight.status().queued,2);
    assert.equal(store.learning.getStatus().queued,1);
    assert.ok(store.library.execute("snapshot",{}).facts.some(f=>f.fact==="Legacy only fact"));
  }finally{await new Promise(r=>server.close(r));store.db.close();}
});

test("performance compact export omits daily duplication and supports selected model",async()=>{
 const {formatPerformanceSummary}=await import("../../src/web/nas-performance-export.ts");
 const stats={count:3,mean:1000,p50:800,p95:2500,min:500,max:2500};
 const model=(provider,model)=>({provider,model,actualModels:[model],calls:4,failedCalls:1,turns:3,failedTurns:0,metrics:{"Turn / chat":stats,"Stage / chat / memory-yield":stats,"Call / chat / legacy":stats,"Stage / chat / custom":stats},daily:[{date:"daily-only-marker",metrics:{"Turn / chat":stats}}]});
 const a=model("arli","DeepSeek"),n=model("nvidia","Nemotron");
 const report={days:7,observedAt:Date.parse("2026-11-28T00:00:00Z"),coverage:{calls:8,chatTraces:6,brainLabTraces:0},groups:[a,n],truncated:false};
 const summary=formatPerformanceSummary(report);
 assert.match(summary,/arli \/ DeepSeek/);assert.match(summary,/nvidia \/ Nemotron/);
 assert.match(summary,/Turn \/ chat: 3 \| 1.00 \| 0.80 \| 2.50/);
 assert.doesNotMatch(summary,/daily-only-marker|legacy|custom/);
 const detail=formatPerformanceSummary(report,a);
 assert.match(detail,/custom/);assert.doesNotMatch(detail,/Nemotron|daily-only-marker|legacy/);
});

test("Arli catalog survives provider settings restart and preserves cache on failed refresh",async()=>{
 const store=openStore(":memory:"),env={ARLIAI_API_KEY:"synthetic-arli-key"};
 let fail=false;
 const options={db:store.db,env,fetchImpl:async()=>Response.json({data:fail?[]:[{id:"Example-Arli-Model"}]})};
 const models=providerSettings(options);
 try{
  await models.refreshArliModels();
  const reopened=providerSettings(options);
  assert.ok(reopened.view().providers.find(p=>p.provider==="arli").models.includes("Example-Arli-Model"));
  fail=true;await assert.rejects(reopened.refreshArliModels(),/No accessible/);
  assert.ok(reopened.view().providers.find(p=>p.provider==="arli").models.includes("Example-Arli-Model"));
  const changed=providerSettings({...options,env:{ARLIAI_API_KEY:"different-arli-key"}});
  assert.ok(!changed.view().providers.find(p=>p.provider==="arli").models.includes("Example-Arli-Model"));
  assert.equal(store.db.prepare("SELECT count(*) AS n FROM nas_arli_catalog").get().n,0);
 }finally{store.db.close();}
});

test("Arli foreground budgets default to 16k and five minutes; validated settings persist",()=>{
  const store=openStore(":memory:"),dir=mkdtempSync(join(tmpdir(),"mikan-arli-budget-"));
  const options={db:store.db,file:join(dir,"providers.json"),env:{MIKAN_PROVIDER:"arli",ARLIAI_API_KEY:"synthetic-arli-key"}};
  try{
    const models=providerSettings(options);
    assert.equal(models.active().arliCompletionTokens,16384);
    assert.equal(models.active().arliTimeoutSeconds,300);
    assert.equal(models.view().arliCompletionTokens,16384);
    assert.equal(models.view().arliTimeoutSeconds,300);
    for(const patch of [{provider:"arli",arliCompletionTokens:0},{provider:"arli",arliTimeoutSeconds:999},{provider:"nvidia",arliCompletionTokens:8192}]){
      assert.throws(()=>models.save(patch),{status:400});
    }
    models.save({provider:"arli",arliCompletionTokens:8192,arliTimeoutSeconds:600});
    const reopened=providerSettings(options);
    assert.equal(reopened.active().arliCompletionTokens,8192);
    assert.equal(reopened.active().arliTimeoutSeconds,600);
  }finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test("Arli partial agent prose is retained only when explicitly enabled and no tool call is incomplete",async()=>{
  const config={provider:"arli",model:"test",key:"synthetic-arli-key"};
  const tool={type:"function",function:{name:"read_dungeon",parameters:{type:"object"}}};
  const base={config,system:"test",history:[],agentTools:[tool],maxTokens:16384,timeoutMs:300000,allowPartialAgent:true};
  const partial=await generateReply({...base,fetchImpl:async(_url,opts)=>{
    assert.equal(JSON.parse(opts.body).max_completion_tokens,16384);
    return Response.json({choices:[{finish_reason:"length",message:{content:"Useful incomplete prose."}}],usage:{completion_tokens:16384}});
  }});
  assert.deepEqual(partial,{content:"Useful incomplete prose.",toolCalls:[],truncated:true});
  const call={id:"bad",type:"function",function:{name:"read_dungeon",arguments:"{"}};
  await assert.rejects(generateReply({...base,fetchImpl:async()=>Response.json({choices:[{finish_reason:"length",message:{content:"A preamble",tool_calls:[call]}}]})}),{code:"output-limit"});
  await assert.rejects(generateReply({...base,fetchImpl:async()=>Response.json({choices:[{finish_reason:"length",message:{content:""}}]})}),{code:"output-limit"});
  await assert.rejects(generateReply({...base,allowPartialAgent:false,fetchImpl:async()=>Response.json({choices:[{finish_reason:"length",message:{content:"Partial prose"}}]})}),{code:"output-limit"});
  const stream=delta=>new Response("data: "+JSON.stringify({choices:[{delta,finish_reason:"length"}]})+"\n\ndata: [DONE]\n\n",{headers:{"content-type":"text/event-stream"}});
  assert.deepEqual(await generateReply({...base,agentStream:true,fetchImpl:async()=>stream({content:"Some prose"})}),{content:"Some prose",toolCalls:[],truncated:true});
  await assert.rejects(generateReply({...base,agentStream:true,fetchImpl:async()=>stream({content:"Preamble",tool_calls:[{index:0,id:"bad",function:{name:"read_dungeon",arguments:"{"}}]})}),{code:"output-limit"});
});
test("foreground Arli private agent uses configured completion budget and marks retained prose incomplete",async()=>{
  const store=openStore(":memory:");
  try{
    const {executeNasTurn}=await import("../turn.mjs");
    const chat=store.newConversation(),question="Beholder recovery";
    store.append(chat.id,"user",question);
    const events=[];
    const result=await executeNasTurn({store,conversationId:chat.id,question,mode:"off",selected:{provider:"arli",model:"test",historyChars:32000,arliCompletionTokens:8192},foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),reserve:()=>{},canRequest:()=>true,activity:e=>events.push(e),
      dungeonFiles:()=>{throw Error("Must not execute");},
      requestModel:async p=>{
        assert.equal(p.maxTokens,8192);assert.equal(p.allowPartialAgent,true);
        return {content:"Partial prose.",toolCalls:[],truncated:true};
      }});
    assert.match(result.answer,/Partial prose\./);
    assert.match(result.answer,/Response cut short/);assert.equal(result.researched.truncated,true);
    assert.ok(events.some(e=>e.title==="Companion answer truncated"));
  }finally{store.db.close();}
});
test("foreground progress timeouts use selected Arli limits and distinct safe diagnostics",async()=>{
  const store=openStore(":memory:"),key="0123456789abcdef0123456789abcdef";
  const models=providerSettings({db:store.db,initial:{provider:"arli",model:"test",key:"synthetic-arli-key"},env:{MIKAN_INFERENCE_PROVIDER_LOCK:"arli"}});
  models.save({provider:"arli",arliFirstOutputSeconds:45,arliStreamIdleSeconds:120});
  let code="first-output-timeout";
  const server=makeServer({store,key,models,config:models.active(),generate:async args=>{
    assert.deepEqual(args.progressTimeouts,{firstOutputMs:45000,idleMs:120000});
    throw Object.assign(Error("private upstream detail"),{code});
  }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  try{
    const url="http://127.0.0.1:"+server.address().port+"/api/chat";
    for(const [errorCode,message] of [["first-output-timeout",/No model output arrived within 45 seconds/],["stream-idle-timeout",/Model output stalled for 120 seconds/]]){
      code=errorCode;
      const chat=store.newConversation();
      const res=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({conversationId:chat.id,text:"Hello",messageId:"timeout-"+code,expectedLastMessageId:null})});
      const body=await res.text();assert.match(body,message);assert.doesNotMatch(body,/private upstream detail/);
      const failure=store.messages(chat.id)[0].inference;
      assert.equal(failure.errorCode,errorCode);assert.equal(failure.firstOutputTimeoutMs,45000);assert.equal(failure.streamIdleTimeoutMs,120000);
      assert.equal(failure.timing.stages.at(-1).errorCode,errorCode);
    }
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});

test("local private agent preserves prompt prefix, reports safe read failure, buffers previews and repairs invalid prose once",async()=>{
 const {companionTurn}=await import("../companion-agent.mjs"),{turnTrace}=await import("../turn.mjs");
 const store=openStore(":memory:");
 try{
  const chat=store.newConversation(),question="Could you read the first chapter?";
  const events=[],previews=[],calls=[],trace=turnTrace("off");let reads=0,reservations=0;
  const toolCall=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
  const result=await companionTurn({store,conversationId:chat.id,question,history:[{role:"user",content:question}],rawHistory:[],memory:{text:"",ids:[],auditLines:[],engine:"obsidian"},profile:store.getProfile(),selected:{provider:"custom",localInference:true,model:"test"},mode:"off",foundation:{guardian:"Synthetic guardian",keeper:"Synthetic keeper"},knowledge:{
    candidates:()=>[{id:"doc1",kind:"notion",title:"Chapter",projectPaths:["Sample / Chapters"],readScopes:["manuscript","scenes","excerpt"]}],
    load:async()=>{if(++reads===1)throw Object.assign(Error("private example text"),{code:"knowledge-manuscript-scope"});return {id:"doc1",kind:"notion",title:"Chapter",content:"Synthetic chapter prose.",coverage:"complete approved manuscript"};}
  },trace,activity:e=>events.push(e),onDelta:()=>{},onPreview:v=>previews.push(v),streamNative:true,reserve:()=>reservations++,canRequest:()=>true,requestModel:async args=>{
    calls.push({system:args.system,history:structuredClone(args.history),choice:args.agentToolChoice});
    const n=calls.length;
    if(n===1){args.onAgentText("Premature prose ");return toolCall("find_knowledge",{query:"Chapter"},"a");}
    if(n===2){assert.match(args.history.at(-1).content,/Sample \/ Chapters/);return toolCall("read_knowledge",{id:"doc1",scope:"full"},"b");}
    if(n===3){assert.match(args.history.at(-1).content,/knowledge-manuscript-scope/);assert.doesNotMatch(args.history.at(-1).content,/private example text/);return toolCall("read_knowledge",{id:"doc1",scope:"manuscript"},"c");}
    if(n===4){assert.equal(args.agentToolChoice,"none");args.onAgentText("Premature prose ");return {content:'<tool_call>{"name":"read_knowledge"}</tool_call>',toolCalls:[]};}
    assert.equal(args.agentToolChoice,"none");assert.equal(args.agentTools,undefined);assert.ok(args.history.every(m=>["user","assistant"].includes(m.role)));assert.match(args.history.at(-1).content,/Synthetic chapter prose/);return "I read the chapter.";
  }});
  assert.equal(reservations,5);assert.equal(reads,2);assert.equal(result.answer,"I read the chapter.");
  assert.deepEqual(previews,["I read the chapter."]);
  assert.ok(calls.slice(0,4).every(c=>c.system===calls[0].system));
  assert.equal(trace.snapshot().modelCalls,5);
  assert.ok(events.some(e=>e.title==="Answer recovery"));
  assert.ok(events.some(e=>e.detail.includes("knowledge-manuscript-scope")));
 }finally{store.db.close();}
});

test("local prose recovery cannot execute tools or repeat beyond one attempt",async()=>{
 const {companionTurn}=await import("../companion-agent.mjs"),{turnTrace}=await import("../turn.mjs");
 const store=openStore(":memory:");
 try{
  let calls=0;
  await assert.rejects(companionTurn({store,conversationId:store.newConversation().id,question:"Read?",history:[{role:"user",content:"Read?"}],rawHistory:[],memory:{text:"",ids:[],auditLines:[]},profile:store.getProfile(),selected:{provider:"custom",localInference:true,model:"test"},mode:"off",trace:turnTrace("off"),activity:()=>{},onDelta:()=>{},reserve:()=>{},canRequest:()=>true,requestModel:async()=>{
    if(++calls===1)return {content:'{"tool":"recall_memory"}',toolCalls:[]};
    return {content:"",toolCalls:[{id:"a",type:"function",function:{name:"recall_memory",arguments:'{"query":"secret"}'}}]};
  }}),{code:"invalid-agent-answer"});
  assert.equal(calls,2);
 }finally{store.db.close();}
});

test("local reply errors are not labeled cloud or quota errors and cached token receipts are optional",async()=>{
 const {replyFailureMessage}=await import("../providers.mjs");
 assert.match(replyFailureMessage({provider:"custom",localInference:true},"invalid-agent-answer",null),/Local model/);
 assert.doesNotMatch(replyFailureMessage({provider:"custom",localInference:true},"network-error",null),/cloud|quota/i);
 assert.match(replyFailureMessage({provider:"custom",localInference:false},"network-error",null),/Provider reply failed/);
 const usages=[];
 await generateReply({config:{provider:"custom",localInference:true,baseUrl:"https://api.example.com/v1",key:"",model:"test"},system:"test",history:[],onUsage:v=>usages.push(v),fetchImpl:async()=>new Response(JSON.stringify({choices:[{message:{content:"Hi"},finish_reason:"stop"}],usage:{prompt_tokens:100,prompt_tokens_details:{cached_tokens:80}}}),{headers:{"content-type":"application/json"}})});
 assert.equal(usages[0].cachedInputTokens,80);
});

test("local document navigation admits a bounded continuation without a novel-specific route",async()=>{
 const {companionTurn}=await import("../companion-agent.mjs"),{turnTrace}=await import("../turn.mjs");
 const store=openStore(":memory:");
 try{
   const question="Read the deployment manual",reads=[],reports=[];let calls=0,dungeonBudget;
   const toolCall=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
   const answer=await companionTurn({store,conversationId:store.newConversation().id,question,history:[{role:"user",content:question}],rawHistory:[],memory:{text:"",ids:[],auditLines:[]},profile:store.getProfile(),selected:{provider:"custom",localInference:true,contextWindow:32768,model:"test"},mode:"off",foundation:{guardian:"synthetic",keeper:"synthetic"},runtime:{memoryMode:"obsidian"},knowledge:{
     candidates:()=>Array.from({length:40},(_,i)=>({id:"doc"+i,kind:"notion",title:"Manual "+i,readScopes:["outline","ordered"]})),
     load:async(p,scope,q,provider,local,opts)=>{reads.push({scope,...opts});if(scope==="outline")return {...p,content:"Outline only",coverage:"outline only",outline:[{section:1,title:"Installation"}],revision:"version"};return {...p,content:opts.offset?"rest":"start",coverage:"ordered partial section range",range:{hasMore:!opts.offset,nextOffset:5}};}
   },dungeonFiles:(q,s,opts)=>{dungeonBudget=opts.maxBytes;return {notes:[{path:"Manual.md",content:"Synthetic note."}],returnedFiles:1,omittedFiles:0,unavailableFiles:0};},
   trace:turnTrace("off"),activity:e=>reports.push(e),onDelta:()=>{},reserve:()=>{},canRequest:()=>true,requestModel:async args=>{
     const n=++calls;
     args.onUsage({inputTokens:n===4?25000:5000});
     if(n===1)return toolCall("find_knowledge",{query:"deployment manual"},"a");
     if(n===2){const result=JSON.parse(args.history.at(-1).content);assert.equal(result.documents.length,16);assert.equal(result.nextOffset,16);return toolCall("read_knowledge",{id:"doc0",scope:"outline"},"b");}
     if(n===3)return toolCall("read_knowledge",{id:"doc0",scope:"ordered"},"c");
     if(n===4)return toolCall("read_knowledge",{id:"doc0",scope:"ordered",offset:5,revision:"version"},"d");
     if(n===5)return toolCall("read_dungeon",{query:"specific deployment note"},"e");
     return {content:"Read the manual sections.",toolCalls:[]};
   }});
   assert.equal(calls,6);assert.equal(reads.length,3);
   assert.ok(reads[2].maxBytes<reads[1].maxBytes);assert.equal(reads[2].offset,5);
   assert.ok(dungeonBudget<=13107);
   assert.equal(answer.researched.sources.length,2);assert.ok(answer.researched.sources.every(s=>s.coverage!=="outline only"));
   assert.deepEqual(answer.researched.retrievalEvents,[
     {tool:"find_knowledge",count:16,status:"completed"},
     {tool:"read_knowledge",count:1,status:"completed",scope:"outline"},
     {tool:"read_knowledge",count:1,status:"completed",scope:"ordered"},
     {tool:"read_knowledge",count:1,status:"completed",scope:"ordered"},
     {tool:"read_dungeon",count:1,status:"completed"}
   ]);
   assert.doesNotMatch(JSON.stringify(answer.researched.retrievalEvents),/Synthetic note|Manual.md|deployment manual/);
 }finally{store.db.close();}
});
