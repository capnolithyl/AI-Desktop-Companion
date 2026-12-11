import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHindsightClient,createHindsight,createHindsightRouter,formatHindsight,recallContext,ownerRetainItem,OWNER_RETAIN_MISSION,CHARACTER_RETAIN_MISSION,personalMemoryEligible} from "../hindsight.mjs";
test("bounded metadata preserves event and mention dates",()=>{
  const lines=formatHindsight({results:[{id:"a",type:"observation",text:"Moved to Hamburg",occurred_start:"2026-11-27",mentioned_at:"2026-11-28"}]});
  assert.equal(JSON.parse(lines[0]).occurred_start,"2026-11-27");
  assert.equal(JSON.parse(lines[0]).mentioned_at,"2026-11-28");
});
test("recall prefers observations, no reflect or redirect",async()=>{
  let call;const client=createHindsightClient({fetcher:async(url,opts)=>{call={url:String(url),opts};return {ok:true,json:async()=>({results:[]})};}});
  await client.recall("sandbox","music");
  assert.match(call.url,/sandbox\/memories\/recall$/);
  assert.equal(JSON.parse(call.opts.body).prefer_observations,true);
  assert.equal(JSON.parse(call.opts.body).max_tokens,500);
  assert.equal(call.opts.redirect,"error");
});
test("unavailable recall can fall back, strict benchmark cannot",async()=>{
  const client={recall:async()=>{throw Error("offline");}};
  assert.equal(await recallContext(client,"test","q",{text:""}),null);
  await assert.rejects(recallContext(client,"test","q",{text:""},{strict:true}));
});
test("default off, explicit consent, idle queue and daily dream caps",async()=>{
  const db=new DatabaseSync(":memory:");db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'); INSERT INTO messages VALUES('u','I love metal');");
  let retained=0,dreamed=0,clock=Date.parse("2026-11-27T12:00:00Z");const client={health:async()=>({status:"healthy",database:"connected"}),retain:async()=>{retained++;return {success:true};},models:async()=>({items:[]}),create:async()=>{dreamed++;return {operation_id:"op"};},operation:async()=>({status:"completed"})};
  const h=createHindsight({db,client,now:()=>clock});const u={id:"u",content:"I love metal"};
  assert.equal(h.enqueue(u,"c",true),false);
  await h.save({mode:"hindsight",capture:true,dreams:true,dailyBatches:1,dailyDreams:1});
  assert.equal(h.enqueue(u,"c",false),false);
  assert.equal(h.enqueue(u,"c",true),true);
  await h.tick({idleMs:1000,consent:true});assert.equal(retained,0);
  await h.tick({idleMs:61000,consent:true});assert.equal(retained,1);
  await h.tick({idleMs:31*60000,consent:true});assert.equal(dreamed,1);
  await h.tick({idleMs:31*60000,consent:true});await h.tick({idleMs:31*60000,consent:true});assert.equal(dreamed,1);
  db.close();
});

test("empty benchmark recall is valid, not a transport failure",async()=>{const r=await recallContext({recall:async()=>({results:[]})},"test","q",{text:"",ids:[],auditLines:[]},{strict:true});assert.equal(r.engine,"hindsight");assert.deepEqual(r.auditLines,[]);});

test("local backend keeps queues, configuration and dream state isolated; selected client follows switch",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'); INSERT INTO messages VALUES('u','I love metal');");
  const calls=[];
  const make=label=>({health:async()=>({status:"healthy",database:"connected"}),recall:async()=>{calls.push(label);return {results:[]};}});
  const router=createHindsightRouter({db,legacyClient:make("legacy"),localClient:make("local")});
  const prefs={mode:"hindsight",capture:true,dreams:false,dailyBatches:1,dailyDreams:0};
  await router.save(prefs);
  router.enqueue({id:"u",content:"I love metal"},"c",true);
  assert.equal(router.status().queued,1);
  assert.equal((await router.probe("local")).selectedBackend,"legacy");
  await router.save({...prefs,backend:"local"});
  assert.equal(router.status().backend,"local");
  assert.equal(router.status().queued,0);
  await router.client.recall("test","query");
  await router.save({...prefs,backend:"legacy"});
  assert.equal(router.status().queued,1);
  await router.client.recall("test","query");
  assert.deepEqual(calls,["local","legacy"]);
  db.close();
});

test("automatic recall evidence has a compact fact cap",()=>{const rows=Array.from({length:30},(_,i)=>({id:String(i),type:"world",text:"Fact "+i}));assert.equal(formatHindsight({results:rows}).length,8);});

test("retain anchors original local date rather than ingestion or UTC midnight",()=>{
 const item=ownerRetainItem({id:"source",content:"Tomorrow Rowan covers my shift.",createdAt:Date.parse("2026-11-28T00:03:31Z")});
 assert.equal(item.timestamp,"2026-11-28T00:03:31.000Z");
 assert.equal(item.metadata.local_date,"2026-11-27");
 assert.match(item.context,/Friday, November 27, 2026/);
 assert.match(item.context,/actor, recipient/);
 assert.equal(item.content,"Tomorrow Rowan covers my shift.");
 assert.equal(item.metadata.source_message_id,"source");
});
test("compact model evidence retains full bounded audit record",async()=>{
 const fact={id:"source-id",document_id:"doc-id",type:"world",text:"Rowan covers both children. "+"A".repeat(600),mentioned_at:"2026-11-28T00:03:31Z"};
 const r=await recallContext({recall:async()=>({results:[fact]})},"bank","q",{text:"",ids:[],auditLines:[]});
 assert.match(r.text,/Rowan covers both children/);assert.doesNotMatch(r.text,/"occurred_start"|source-id|doc-id/);
 assert.equal(JSON.parse(r.auditLines[0]).document_id,"doc-id");assert.equal(JSON.parse(r.auditLines[0]).text,fact.text);
});

test("Hindsight recall errors report safe HTTP and timeout metadata, not raw response content",async()=>{
  const base={text:"",ids:[],auditLines:[]};let observed;
  const client=createHindsightClient({fetcher:async()=>new Response("private upstream message",{status:429,headers:{"retry-after":"20","x-secret":"private"}})});
  assert.equal(await recallContext(client,"test","private query",base,{onOutcome:v=>{observed=v;}}),null);
  assert.equal(observed.status,"http-429");assert.equal(observed.diagnostic.kind,"rate-limit");assert.equal(observed.diagnostic.httpStatus,429);assert.equal(observed.diagnostic.timeoutMs,10000);
  assert.deepEqual(observed.diagnostic.quotaHeaders,{"retry-after":"20"});
  assert.ok(!JSON.stringify(observed).includes("private"));
  const timed=createHindsightClient({fetcher:async()=>{throw new DOMException("private","TimeoutError");}});
  await recallContext(timed,"test","private query",base,{onOutcome:v=>{observed=v;}});
  assert.equal(observed.status,"timeout");assert.equal(observed.diagnostic.timeoutMs,10000);assert.equal(observed.diagnostic.httpStatus,null);
});

test("diagnostic bank inspection paginates and explicitly reports limits or unavailable banks",async()=>{
  const {inspectHindsightBank}=await import("../hindsight.mjs");
  const rows=Array.from({length:101},(_,i)=>({id:"fact-"+i,text:"Memory "+i,fact_type:"world",document_id:"doc-"+i,metadata:{source_message_id:"message-"+i,api_key:"not-exported"},embedding:[0.1,0.2]}));
  const calls=[];
  const client={listMemories:async(bank,{offset,limit})=>{calls.push({bank,offset,limit});return {items:rows.slice(offset,offset+limit),total:rows.length};}};
  const result=await inspectHindsightBank(client,"test");
  assert.equal(result.status,"complete");assert.equal(result.exported,101);assert.equal(result.total,101);
  assert.deepEqual(calls.map(x=>x.offset),[0,100]);assert.equal(result.items[100].document_id,"doc-100");
  assert.equal(result.items[0].metadata.source_message_id,"message-0");assert.ok(!JSON.stringify(result).includes("not-exported"));assert.equal(result.items[0].embedding,undefined);
  const capped=await inspectHindsightBank(client,"test",{maxRows:5});assert.equal(capped.status,"size-limit");assert.equal(capped.exported,5);
  const failed=await inspectHindsightBank({listMemories:async()=>{throw Object.assign(Error("private error"),{status:404});}},"missing");
  assert.equal(failed.status,"not-found");assert.equal(failed.exported,0);assert.ok(!JSON.stringify(failed).includes("private error"));
  const repeated=await inspectHindsightBank({listMemories:async()=>({items:rows.slice(0,100),total:101})},"test");
  assert.equal(repeated.status,"invalid-or-changing-pagination");
});

test("Hindsight character capture is opt-in and isolated from owner capture",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'); INSERT INTO messages VALUES('u','I love metal'),('a','I like orange');");
  const calls=[],client={health:async()=>({status:"healthy",database:"connected"}),retain:async(bank,items)=>{calls.push({bank,items});return {success:true,items_count:items.length};}};
  const h=createHindsight({db,client});
  const prefs={mode:"hindsight",capture:true,dreams:false,dailyBatches:5,dailyDreams:0};
  try{
    await h.save(prefs);
    assert.equal(h.enqueue({id:"a",content:"I like orange"},"c",true,"mikan-experimental-character"),false);
    await h.save({...prefs,captureCharacter:true});
    assert.equal(h.enqueue({id:"u",content:"I love metal"},"c",true),true);
    assert.equal(h.enqueue({id:"a",content:"I like orange"},"c",true,"mikan-experimental-character"),true);
    await h.save({...prefs,captureCharacter:true,mode:"sqlite"});
    await h.tick({idleMs:70000,consent:true,characterConsent:true});assert.equal(calls.length,0);assert.equal(h.status().queued,2);
    await h.save({...prefs,captureCharacter:true});
    await h.tick({idleMs:70000,consent:true,characterConsent:true});
    await h.tick({idleMs:70000,consent:true,characterConsent:true});
    assert.deepEqual(calls.map(c=>c.bank),["mikan-experimental-user","mikan-experimental-character"]);
    assert.equal(calls[1].items[0].metadata.source,"mikan-character-message");
    assert.match(calls[1].items[0].context,/fictional canon/);
  }finally{db.close();}
});

test("selective extraction retains original source and labels context as reference only",()=>{
  const time=Date.parse("2026-12-01T20:00:00Z");
  const item=ownerRetainItem({id:"current",content:"We opted for rEFInd.",createdAt:time,prior:[
    {content:"Mikan OS is based on Fedora KDE.",created_at:time-1000},
    {content:"Earlier project details.",created_at:time-2000}
  ]});
  assert.equal(item.content,"We opted for rEFInd.");
  assert.equal(item.metadata.source_message_id,"current");
  assert.match(item.context,/Extract zero facts/);
  assert.match(item.context,/the repositories are saved/);
  assert.match(item.context,/never extract them again/);
  assert.match(item.context,/Mikan OS is based on Fedora KDE/);
  assert.match(item.context,/2026-12-01T19:59:59.000Z/);
});
test("native config applies only retention fields, separately for each bank",async()=>{
  const calls=[];
  const client=createHindsightClient({fetcher:async(url,opts)=>{
    calls.push({url:String(url),method:opts.method,body:opts.body?JSON.parse(opts.body):null});
    return {ok:true,json:async()=>({config:opts.method==="PATCH"?JSON.parse(opts.body).updates:{retain_extraction_mode:"verbose",unrelated:true}})};
  }});
  for(const bank of ["mikan-experimental-user","mikan-experimental-character"])assert.equal(await client.ensureRetentionPolicy(bank),true);
  assert.deepEqual(calls.map(c=>c.method),["GET","PATCH","GET","PATCH"]);
  assert.deepEqual(calls[1].body,{updates:{retain_mission:OWNER_RETAIN_MISSION,retain_extraction_mode:"concise"}});
  assert.deepEqual(calls[3].body,{updates:{retain_mission:CHARACTER_RETAIN_MISSION,retain_extraction_mode:"concise"}});
});
test("matching native config avoids unnecessary patch",async()=>{
  let calls=0;
  const client=createHindsightClient({fetcher:async(url,opts)=>{
    calls++;assert.equal(opts.method,"GET");return {ok:true,json:async()=>({config:{retain_mission:OWNER_RETAIN_MISSION,retain_extraction_mode:"concise"}})};
  }});
  assert.equal(await client.ensureRetentionPolicy("mikan-experimental-user"),true);
  assert.equal(calls,1);
});
test("retention worker uses only prior queued same-bank conversation context; native failure falls back",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'),('other'); INSERT INTO messages VALUES('a','Mikan OS is based on Fedora KDE.'),('b','We opted for rEFInd.'),('future','Later unrelated decision.'),('x','Other conversation content.'),('y','Never consented to retention.');");
  const time=Date.parse("2026-12-01T20:00:00Z"),calls=[];let attempts=0;
  const client={health:async()=>({status:"healthy",database:"connected"}),ensureRetentionPolicy:async()=>{attempts++;throw Error("unsupported");},retain:async(bank,items)=>{calls.push(items);return {success:true,items_count:items.length};}};
  const h=createHindsight({db,client,now:()=>time});
  try{
    await h.save({mode:"hindsight",capture:true,dreams:false,dailyBatches:4,dailyDreams:0});
    h.enqueue({id:"a",content:"Mikan OS is based on Fedora KDE.",createdAt:time-3000},"c",true);
    h.enqueue({id:"x",content:"Other conversation content.",createdAt:time-2000},"other",true);
    h.enqueue({id:"y",content:"Never consented to retention.",createdAt:time-1500},"c",false);
    h.enqueue({id:"b",content:"We opted for rEFInd.",createdAt:time-1000},"c",true);
    h.enqueue({id:"future",content:"Later unrelated decision.",createdAt:time},"c",true);
    await h.tick({idleMs:70000,consent:true});
    const b=calls[0].find(i=>i.metadata.source_message_id==="b");
    assert.ok(b);
    assert.match(b.context,/Mikan OS is based on Fedora KDE/);
    assert.doesNotMatch(b.context,/Other conversation content|Never consented|Later unrelated decision/);
    assert.equal(h.status().runs[0].detail.retentionPolicy,"item-context-only");
    await h.tick({idleMs:70000,consent:true});
    assert.equal(attempts,1);
  }finally{db.close();}
});

test("opt-in owner privacy allows personal topics and plain HTTPS but blocks secrets and identifiers",()=>{
  const sample="My faith is Christian, my salary changed, and my project is https://github.com/example/demo";
  assert.equal(personalMemoryEligible(sample),true);
  assert.equal(personalMemoryEligible("My medical appointment was on Monday"),true);
  for(const text of ["my password is example","email me at owner@example.com","https://example.com/?token=abc","https://user:pass@example.com/","my SSN is 123-45-6789","a custom-key-example"]){
    assert.equal(personalMemoryEligible(text,v=>v.includes("custom-key-example")),false,text);
  }
});
test("broader capture requires local backend and lock; standard behavior and consent remain",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'); INSERT INTO messages VALUES('u','My salary changed.'); INSERT INTO messages VALUES('p','My medical appointment was Monday.');");
  const queries=[],items=[];
  const client={health:async()=>({status:"healthy",database:"connected"}),recall:async(bank,query)=>{queries.push(query);return {results:[]};},retain:async(bank,rows)=>{items.push(...rows);return {success:true,items_count:rows.length};}};
  try{
    assert.throws(()=>createHindsightRouter({db,legacyClient:client,localClient:client,personalMemory:true}),/approved inference lock/);
    const standard=createHindsightRouter({db,legacyClient:client,localClient:client});
    const prefs={backend:"local",mode:"hindsight",capture:true,captureCharacter:true,dreams:false,dailyBatches:4,dailyDreams:0};
    await standard.save(prefs);
    const u={id:"u",content:"My salary changed.",createdAt:2000},p={id:"p",content:"My medical appointment was Monday.",createdAt:1000};
    assert.equal(standard.enqueue(u,"c",true),false);
    assert.equal((await standard.context({question:"What is my salary?"})).recallDiagnostics[0].status,"privacy-or-disabled");
    const personal=createHindsightRouter({db,legacyClient:client,localClient:client,localOnly:true,personalMemory:true,secretCheck:v=>v.includes("custom-key-example")});
    assert.equal(personal.status().privacyMode,"personal");
    await assert.rejects(personal.save({...prefs,backend:"legacy"}),/requires local/);
    assert.equal(personal.enqueue(u,"c",false),false);
    assert.equal(personal.enqueue(p,"c",true),true);
    assert.equal(personal.enqueue(u,"c",true),true);
    assert.equal(personal.enqueue({...u,content:"My salary changed."},"c",true,"mikan-experimental-character"),false);
    assert.equal(personal.enqueue({...u,content:"custom-key-example"},"c",true),false);
    await personal.tick({idleMs:70000,consent:true,characterConsent:true});
    assert.equal(items.length,2);
    assert.match(items.find(i=>i.metadata.source_message_id==="u").context,/My medical appointment was Monday/);
    await personal.context({question:"What is my salary?"});
    assert.equal(queries.at(-1),"What is my salary?");
    assert.equal((await personal.context({question:"custom-key-example"})).recallDiagnostics[0].status,"privacy-or-disabled");
  }finally{db.close();}
});

test("Dungeon recall stays in a dedicated fixed bank and excludes observations and credentials",async()=>{
  const {createDungeonSearch}=await import("../dungeon.mjs");
  const calls=[];
  const client=createHindsightClient({fetcher:async(url,options)=>{
    calls.push({url:String(url),body:JSON.parse(options.body)});
    return {ok:true,json:async()=>({results:[
      {type:"world",text:"Pumpkin guards the library.",context:"obsidian",document_id:"note-1"},
      {type:"observation",text:"Derived observation"},
      {type:"world",text:"credential custom-secret-1234"},
      {type:"world",text:"Pumpkin guards the library."}
    ]})};
  }});
  const search=createDungeonSearch({client,secretCheck:v=>v.includes("custom-secret-1234")});
  const result=await search("Who guards the library?");
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/\/banks\/mikan-dungeon\/memories\/recall$/);
  assert.deepEqual(calls[0].body.types,["world","experience"]);
  assert.equal(calls[0].body.prefer_observations,false);
  assert.deepEqual(result.excerpts,[{text:"Pumpkin guards the library.",context:"obsidian",document_id:"note-1"}]);
  await assert.rejects(search("custom-secret-1234"),/Invalid Dungeon query/);
  assert.equal(calls.length,1);
});

test("local private capture holds queued owner text when disabled and never queues private assistant replies",async()=>{
  const {openStore}=await import("../storage.mjs");
  const {markFoundationChat}=await import("../foundation.mjs");
  const store=openStore(":memory:");
  try{
    const c=store.newConversation();
    const u=store.append(c.id,"user","I prefer green tea.");
    const assistant=store.append(c.id,"assistant","PRIVATE_ASSISTANT_OR_FOUNDATION_TEXT");
    markFoundationChat(store.db,c.id);
    const retained=[];
    const client={health:async()=>({status:"healthy",database:"connected"}),retain:async(bank,items)=>{retained.push({bank,items});return {success:true};}};
    const opts={db:store.db,client,namespace:"local",personalMemory:true};
    const prefs={mode:"hindsight",capture:true,captureCharacter:true,dreams:false,dailyBatches:4,dailyDreams:0};
    const enabled=createHindsight({...opts,foundationOwnerCapture:true});
    await enabled.save(prefs);
    assert.equal(enabled.enqueue(u,c.id,false),false);
    assert.equal(enabled.enqueue(assistant,c.id,true,"mikan-experimental-character"),false);
    assert.equal(enabled.enqueue(assistant,c.id,true),false);
    assert.equal(enabled.enqueue(u,c.id,true),true);
    const disabled=createHindsight(opts);
    await disabled.tick({idleMs:61000,consent:true,characterConsent:true});
    assert.equal(disabled.status().queued,1);
    assert.equal(retained.length,0);
    await enabled.tick({idleMs:61000,consent:true,characterConsent:true});
    assert.equal(retained.length,1);
    assert.equal(retained[0].bank,"mikan-experimental-user");
    assert.equal(retained[0].items[0].content,u.content);
    assert.doesNotMatch(JSON.stringify(retained),/PRIVATE_ASSISTANT_OR_FOUNDATION_TEXT/);
    assert.equal(enabled.status().queued,0);
  }finally{store.db.close();}
});
