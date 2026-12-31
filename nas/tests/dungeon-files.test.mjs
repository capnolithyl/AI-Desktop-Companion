import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,symlinkSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createDungeonFileSearch,dungeonByteBudget} from "../dungeon-files.mjs";
import {runtimeAwareness} from "../runtime-awareness.mjs";
import {openStore} from "../storage.mjs";
import {executeNasTurn} from "../turn.mjs";

test("runtime is rebuilt for every model selection, never includes keys or endpoints",()=>{
  const config={provider:"arli",model:"First-Model",key:"sensitive-secret-key",baseUrl:"https://secret.invalid"};
  const options={selected:config,mode:"off",foundation:true,memoryMode:"hindsight",memoryBackend:"local",dungeonKind:"whole",tools:["read_dungeon","recall_memory"]};
  const first=runtimeAwareness(options);
  assert.match(first,/Arli AI.*First-Model/);
  assert.match(first,/hindsight; Hindsight backend: local/);
  assert.match(first,/read_dungeon, recall_memory/);
  assert.doesNotMatch(first,/sensitive-secret-key|secret.invalid/);
  const second=runtimeAwareness({...options,selected:{...config,model:"Second-Model"}});
  assert.match(second,/Second-Model/);assert.doesNotMatch(second,/First-Model/);
});
test("whole Markdown selection, full collection, fresh edits, exclusions and budget",()=>{
  const dir=mkdtempSync(join(tmpdir(),"mikan-whole-")),root=join(dir,"Shared");
  try{
    mkdirSync(root);mkdirSync(join(root,"Projects"));mkdirSync(join(root,"Review Only"));mkdirSync(join(root,".hidden"));
    const a="# Beholder\n"+"Complete content, no excerpts.\n".repeat(100);
    writeFileSync(join(root,"Projects","Beholder.md"),a);
    writeFileSync(join(root,"Other.md"),"# Unrelated\nSome music.");
    writeFileSync(join(root,"Review Only","blocked.md"),"NEVER_READ");
    writeFileSync(join(root,".hidden","blocked.md"),"NEVER_READ");
    writeFileSync(join(root,"OptOut.md"),"---\nscope: private\n---\nNEVER_READ");
    writeFileSync(join(dir,"Outside.md"),"NEVER_READ");
    symlinkSync(join(dir,"Outside.md"),join(root,"Link.md"));
    const entrance=join(dir,"Entrance.md");writeFileSync(entrance,"# Entrance\nWelcome.");
    const read=createDungeonFileSearch({root,rootNotes:{"Entrance.md":entrance},maxBytes:16384});
    const found=read("Tell me about Beholder");
    assert.equal(found.notes[0].content,a);
    assert.equal(found.notes[0].path,"Shared/Projects/Beholder.md");
    assert.equal(found.coverage,"whole-files");assert.equal(found.completeCollection,false);
    const all=read("Entire vault",undefined,{all:true});
    assert.equal(all.completeCollection,true);assert.equal(all.returnedFiles,3);
    assert.doesNotMatch(JSON.stringify(all),/NEVER_READ/);
    writeFileSync(join(root,"Other.md"),"# Updated\nFresh content.");
    assert.match(JSON.stringify(read("all",undefined,{all:true})),/Fresh content/);
    writeFileSync(join(root,"Huge.md"),"x".repeat(6000));
    const limited=createDungeonFileSearch({root,rootNotes:{},maxBytes:4096})("all",undefined,{all:true});
    assert.equal(limited.completeCollection,false);assert.equal(limited.unavailableFiles,1);
    assert.ok(Buffer.byteLength(JSON.stringify(limited))<=4096);
    assert.throws(()=>dungeonByteBudget("invalid"));
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test("same private conversation uses current model and whole-note tool, never external index or web",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="Tell me about Beholder";
    store.append(chat.id,"user",question);
    const forbidden=()=>{throw Error("Unexpected external call");};
    const event=[];let calls=0,reads=0;
    const args={store,conversationId:chat.id,question,mode:"off",foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),runtime:{memoryMode:"hindsight",memoryBackend:"local"},reserve:()=>{},canRequest:()=>true,search:forbidden,read:forbidden,dungeonSearch:forbidden,activity:e=>event.push(e),dungeonFiles:(query,signal,scope)=>{
      reads++;assert.equal(query,"Beholder architecture");assert.equal(scope.all,false);
      return {notes:[{path:"Shared/Beholder.md",content:"FULL_PRIVATE_MARKDOWN"}],returnedFiles:1,omittedFiles:0,unavailableFiles:0};
    }};
    const result=await executeNasTurn({...args,selected:{provider:"arli",model:"Model-A",historyChars:32000},requestModel:async p=>{
      calls++;assert.match(p.system,/Model-A/);assert.deepEqual(p.agentTools.map(t=>t.function.name),["read_dungeon"]);
      if(calls===1)return {toolCalls:[{id:"1",type:"function",function:{name:"read_dungeon",arguments:JSON.stringify({query:"Beholder architecture",scope:"relevant"})}}],content:""};
      assert.equal(p.agentToolChoice,"none");assert.match(JSON.stringify(p.history),/FULL_PRIVATE_MARKDOWN/);
      assert.match(JSON.parse(p.history.at(-1).content).hostConversationReminder,/Stay in character/);
      assert.match(JSON.parse(p.history.at(-1).content).hostConversationReminder,/invent evidence/);
      return {toolCalls:[],content:"Beholder answer."};
    }});
    assert.equal(result.researched.foundationUsed,true);assert.equal(result.researched.dungeonUsed,true);assert.equal(reads,1);assert.equal(calls,2);
    assert.deepEqual(result.researched.retrievalEvents,[{tool:"read_dungeon",count:1,status:"completed"}]);
    assert.doesNotMatch(JSON.stringify(event),/FULL_PRIVATE_MARKDOWN/);
    store.append(chat.id,"assistant",result.answer,{dungeonUsed:true,retrievalEvents:result.researched.retrievalEvents});store.append(chat.id,"user","Which model now?");
    const next=await executeNasTurn({...args,question:"Which model now?",selected:{provider:"arli",model:"Model-B",historyChars:32000},requestModel:async p=>{
      assert.match(p.system,/Model-B/);assert.doesNotMatch(p.system,/Model-A/);return {toolCalls:[],content:"Model B."};
    }});
    assert.equal(reads,1);assert.deepEqual(next.researched.retrievalEvents,[]);assert.equal(next.researched.dungeonUsed,true);
  }finally{store.db.close();}
});

test("ranked full-note search avoids common-word floods and retains directly related notes",()=>{
  const dir=mkdtempSync(join(tmpdir(),"mikan-relevance-"));
  try{
    for(let i=0;i<60;i++)writeFileSync(join(dir,"Other Project "+i+".md"),"# Other project "+i+"\nCurrent status next work and deployment. Runagaldr is listed in the project archive.");
    const runagaldr="# Runagaldr\nCurrent project. Related: [[Runagaldr Editorial]], [[Runagaldr Deployment]].";
    writeFileSync(join(dir,"Runagaldr.md"),runagaldr);
    writeFileSync(join(dir,"Runagaldr Editorial.md"),"# Runagaldr Editorial\nReview workflow and publication.");
    writeFileSync(join(dir,"Runagaldr Deployment.md"),"# Runagaldr Deployment\nLive build receipts.");
    writeFileSync(join(dir,"Beholder.md"),"# Beholder\nNAS. [[Phylactery]] and [[Infrastructure Bestiary]].");
    writeFileSync(join(dir,"Phylactery.md"),"# Phylactery\nIndependent backups and recovery for Beholder.");
    writeFileSync(join(dir,"Infrastructure Bestiary.md"),"# Infrastructure Bestiary\nBeholder service inventory.");
    writeFileSync(join(dir,"Runes of Yggdrasil.md"),"# Runes of Yggdrasil\nTactical strategy, arrow mechanics.");
    writeFileSync(join(dir,"OptOut.md"),"---\nscope: private\n---\n# Runagaldr\nPRIVATE_SENTINEL");
    const read=createDungeonFileSearch({root:dir,rootNotes:{}});
    const result=read("What should we tackle next on Runagaldr?");
    assert.equal(result.notes[0].path,"Shared/Runagaldr.md");
    assert.equal(result.notes[0].content,runagaldr);
    assert.ok(result.returnedFiles<=8);
    assert.ok(result.omittedForRelevance>0);
    assert.equal(result.omittedFiles,0);
    assert.ok(result.notes.some(n=>n.path==="Shared/Runagaldr Editorial.md"));
    assert.ok(result.notes.some(n=>n.path==="Shared/Runagaldr Deployment.md"));
    assert.doesNotMatch(JSON.stringify(result),/PRIVATE_SENTINEL/);
    const nas=read("What happens if Beholder dies tomorrow?");
    assert.equal(nas.notes[0].path,"Shared/Beholder.md");
    assert.ok(nas.notes.some(n=>n.path==="Shared/Phylactery.md"));
    assert.ok(nas.notes.some(n=>n.path==="Shared/Infrastructure Bestiary.md"));
    assert.equal(read("How would you improve Runes of Yggdrasil?").notes[0].path,"Shared/Runes of Yggdrasil.md");
    assert.equal(read("unmatchedxyz").returnedFiles,0);
    const all=read("all",undefined,{all:true});
    assert.equal(all.returnedFiles,67);assert.equal(all.completeCollection,true);assert.equal(all.omittedForRelevance,0);
    assert.throws(()=>createDungeonFileSearch({root:join(dir,"absent"),rootNotes:{}})("Beholder"),{code:"dungeon-file-missing"});
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test("invalid scope gets a precise diagnostic and can recover within the same turn",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="What happens if Beholder dies tomorrow?";
    store.append(chat.id,"user",question);
    let calls=0,reads=0;
    const events=[];
    const result=await executeNasTurn({store,conversationId:chat.id,question,mode:"off",selected:{provider:"arli",model:"test",historyChars:32000},foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),reserve:()=>{},canRequest:()=>true,activity:e=>events.push(e),
      dungeonFiles:(query,signal,opts)=>{reads++;assert.equal(query,"Beholder");assert.equal(opts.all,false);return {notes:[{path:"Shared/Beholder.md",content:"PRIVATE_BODY"}],returnedFiles:1,omittedFiles:0,unavailableFiles:0};},
      requestModel:async p=>{
        calls++;
        assert.match(p.system,/THIS TURN/);
        assert.match(p.system,/Technical competence and personality are complementary/);
        if(calls===1)return {content:"",toolCalls:[{id:"bad",type:"function",function:{name:"read_dungeon",arguments:JSON.stringify({query:"PRIVATE_QUERY",scope:"wrong"})}}]};
        if(calls===2){
          assert.match(JSON.stringify(p.history),/invalid-scope/);assert.equal(p.agentToolChoice,"auto");
          return {content:"",toolCalls:[{id:"fixed",type:"function",function:{name:"read_dungeon",arguments:JSON.stringify({query:"Beholder"})}}]};
        }
        assert.match(JSON.stringify(p.history),/PRIVATE_BODY/);
        return {content:"Recovered.",toolCalls:[]};
      }});
    assert.equal(result.answer,"Recovered.");assert.equal(reads,1);assert.equal(calls,3);
    assert.ok(events.some(e=>e.title==="Companion tool not completed"&&e.lines.includes("invalid-scope")));
    assert.doesNotMatch(JSON.stringify(events),/PRIVATE_QUERY|PRIVATE_BODY/);
  }finally{store.db.close();}
});
test("filesystem errors are sanitized and distinguish permissions from quota",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="Beholder recovery";
    store.append(chat.id,"user",question);
    const events=[];let calls=0;
    const result=await executeNasTurn({store,conversationId:chat.id,question,mode:"off",selected:{provider:"arli",model:"test",historyChars:32000},foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),reserve:()=>{},canRequest:()=>true,activity:e=>events.push(e),
      dungeonFiles:()=>{throw Object.assign(Error("PRIVATE_HOST_PATH"),{code:"dungeon-permission-denied"});},
      requestModel:async p=>{
        if(++calls===1)return {content:"",toolCalls:[{id:"read",type:"function",function:{name:"read_dungeon",arguments:'{"query":"Beholder","scope":"relevant"}'}}]};
        assert.match(JSON.stringify(p.history),/dungeon-permission-denied/);assert.doesNotMatch(JSON.stringify(p.history),/PRIVATE_HOST_PATH/);
        return {content:"The approved mount is unreadable.",toolCalls:[]};
      }});
    assert.equal(result.answer,"The approved mount is unreadable.");
    assert.ok(events.some(e=>e.lines?.includes("dungeon-permission-denied")));
    assert.doesNotMatch(JSON.stringify(events),/PRIVATE_HOST_PATH/);
  }finally{store.db.close();}
});

import {makeServer} from "../server.mjs";
import {providerSettings} from "../provider-settings.mjs";
import {createHindsight} from "../hindsight.mjs";
import {obsidianBaseline,pack,parsePack,runQueue} from "../../src/web/brain-prompts.ts";

test("Obsidian baseline round-trips with separate chats and sequential follow-ups",async()=>{
  const tests=parsePack(JSON.stringify(pack(obsidianBaseline)));
  assert.deepEqual(tests,obsidianBaseline);
  const sent=[];
  await runQueue(tests,()=>false,async()=>String(sent.push([])),async(id,test,i,last)=>{
    assert.equal(last,i?String(i):null);
    sent[Number(id)-1].push(test.turns[i]);
    return String(i+1);
  });
  assert.equal(sent.length,10);
  assert.equal(sent.flat().length,12);
  assert.deepEqual(sent,tests.map(t=>t.turns));
});

test("shared Brain Lab queue keeps the chat and last message across topic boundaries, while the default stays isolated",async()=>{
  const tests=[{name:"first",turns:["alpha","beta"]},{name:"second",turns:["gamma"]},{name:"third",turns:["delta"]}];
  let created=0;const sent=[];
  await runQueue(tests,()=>false,async()=>String(++created),async(id,test,i,last)=>{
    sent.push([id,test.turns[i],last]);return "reply-"+sent.length;
  },"shared");
  assert.equal(created,1);
  assert.deepEqual(sent,[["1","alpha",null],["1","beta","reply-1"],["1","gamma","reply-2"],["1","delta","reply-3"]]);
  let stopped=false;created=0;sent.length=0;
  await runQueue(tests,()=>stopped,async()=>String(++created),async(id,test,i,last)=>{
    sent.push([id,test.turns[i],last]);if(sent.length===2)stopped=true;return "reply-"+sent.length;
  },"shared");
  assert.equal(created,1);assert.equal(sent.length,2);
  // Starting a new shared run must create its own chat, with no stale cursor.
  await runQueue(tests.slice(1,2),()=>false,async()=>String(++created),async(id,test,i,last)=>{
    assert.equal(id,"2");assert.equal(last,null);return "fresh";
  },"shared");
  await assert.rejects(runQueue(tests,()=>false,async()=>String(++created),async()=>{throw Error("failed turn");},"shared"),/failed turn/);
  assert.equal(created,3);
});

test("Obsidian only isolates both chat paths, survives restart and restores the previous engine",async()=>{
  const store=openStore(":memory:"),key="x".repeat(40),dir=mkdtempSync(join(tmpdir(),"mikan-isolation-"));
  let server,mode="off",unexpected=0;
  const stop=()=>new Promise(resolve=>server.close(resolve));
  const calls=[];
  try{
    const models=providerSettings({db:store.db,env:{MIKAN_INFERENCE_PROVIDER_LOCK:"custom",MIKAN_LOCAL_INFERENCE_BASE_URL:"https://mikan.example.ts.net/v1"}});
    const hindsight=createHindsight({db:store.db,namespace:"local",foundationOwnerCapture:true});
    hindsight.backend=()=>"local";
    const forbidden=()=>{unexpected++;throw Error("Inactive memory path");};
    hindsight.context=hindsight.enqueue=hindsight.tick=forbidden;
    store.db.exec("UPDATE nas_hindsight_local_config SET mode='hindsight',capture=1,dreams=1");
    const settings=hindsight.config();
    store.addMemory("PRIVATE_SENTINEL");
    writeFileSync(join(dir,"Beholder.md"),"# Beholder\nWhole file test.");
    async function start(mounted){
      server=makeServer({store,models,key,hindsight,research:{get:()=>mode,engine:()=>"native"},
        foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),foundationOwnerCapture:true,
        dungeonSearch:forbidden,dungeonFiles:mounted?createDungeonFileSearch({root:dir,rootNotes:{}}):undefined,
        generate:async args=>{
          calls.push(args);
          if(args.history.at(-1).role==="tool")return {content:"Found the note.",toolCalls:[]};
          return {content:"",toolCalls:[{id:"one",type:"function",function:{name:"read_dungeon",arguments:'{"query":"Beholder"}'}}]};
        }});
      await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    }
    const request=(route,method="GET",body,token=key)=>fetch("http://127.0.0.1:"+server.address().port+"/api/"+route,
      {method,headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body)});
    const toggle=enabled=>request("obsidian-only","PUT",{enabled});
    await start(true);
    assert.equal((await request("obsidian-only","PUT",{enabled:true},"wrong")).status,401);
    mode="auto";
    assert.equal((await toggle(true)).status,409);
    mode="off";
    assert.equal((await (await toggle(true)).json()).obsidianOnly,true);
    assert.equal((await request("hindsight/probe","POST",{})).status,409);
    assert.equal((await request("research","PUT",{mode:"auto"})).status,409);
    const normal=store.newConversation().id;
    const send=conversationId=>request("chat","POST",{conversationId,text:"Tell me about Beholder"});
    assert.match(await (await send(normal)).text(),/Found the note/);
    assert.equal(store.messages(normal).at(-1).inference.memoryEngine,"obsidian");
    const lab=await (await request("brain-lab/chat","POST",{})).json();
    const stream=await (await send(lab.id)).text();
    const report=JSON.parse(stream.match(/event: lab-report\ndata: (.*)/)[1]);
    assert.equal(report.memoryMode,"obsidian");
    assert.equal(report.captureSkipped,true);
    assert.equal(report.dungeon.files[0].path,"Shared/Beholder.md");
    assert.equal(calls.length,4);
    for(const i of [0,2]){
      assert.deepEqual(calls[i].agentTools.map(t=>t.function.name),["read_dungeon"]);
      assert.match(JSON.stringify(calls[i+1].history),/Whole file test/);
      assert.doesNotMatch(JSON.stringify([calls[i].system,calls[i+1].history]),/PRIVATE_SENTINEL/);
    }
    const firstReply=JSON.parse(stream.match(/event: done\ndata: (.*)/)[1]).message;
    const follow=await request("chat","POST",{conversationId:lab.id,text:"Now another synthetic topic.",messageId:"shared-lab-followup",expectedLastMessageId:firstReply.id});
    const followStream=await follow.text();
    assert.equal(follow.status,200);assert.match(followStream,/event: lab-report/);
    assert.equal(calls.length,6);
    assert.match(JSON.stringify(calls[4].history),/Tell me about Beholder/);
    assert.match(JSON.stringify(calls[4].history),/Found the note/);
    assert.match(JSON.stringify(calls[4].history),/Now another synthetic topic/);
    assert.equal(store.exists(lab.id),false);
    assert.equal((await request("brain-lab/chat","DELETE")).status,200);
    assert.equal((await send(lab.id)).status,404);
    assert.equal(unexpected,0);
    await stop();
    await start(false);
    assert.equal((await (await request("hindsight")).json()).obsidianOnly,true);
    assert.equal((await send(normal)).status,409);
    assert.equal((await (await toggle(false)).json()).obsidianOnly,false);
    assert.equal((await toggle(true)).status,409);
    assert.deepEqual(hindsight.config(),settings);
    assert.match(JSON.stringify(store.listMemories()),/PRIVATE_SENTINEL/);
  }finally{
    if(server?.listening)await stop();
    store.db.close();rmSync(dir,{recursive:true,force:true});
  }
});

test("per-turn evidence budget keeps Dungeon notes whole and reports omissions",()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-budget-"));
  try{
    const body="# Reference\n"+"Synthetic evidence.\n".repeat(180);
    writeFileSync(join(root,"Reference A.md"),body);
    writeFileSync(join(root,"Reference B.md"),body);
    const search=createDungeonFileSearch({root,rootNotes:{},maxBytes:16384});
    const full=search("Reference",undefined,{all:true});
    assert.equal(full.returnedFiles,2);
    assert.equal(full.completeCollection,true);
    const limited=search("Reference",undefined,{all:true,maxBytes:4700});
    assert.equal(limited.returnedFiles,1);
    assert.equal(limited.omittedFiles,1);
    assert.equal(limited.completeCollection,false);
    assert.equal(limited.notes[0].content,body);
    const empty=search("Reference",undefined,{all:true,maxBytes:0});
    assert.equal(empty.returnedFiles,0);
    assert.equal(empty.omittedFiles,2);
  }finally{rmSync(root,{recursive:true,force:true});}
});

 test("directory is bounded, stable across body edits, fresh on revocation, and shares note exclusions",()=>{
  const root=mkdtempSync(join(tmpdir(),"mikan-directory-"));
  try{
    writeFileSync(join(root,"Hardware.md"),"# Hardware\nSYNTHETIC_BODY");
    writeFileSync(join(root,"Private.md"),"---\nretrieval: never\n---\nhidden");
    writeFileSync(join(root,"Credential.md"),"SECRET_SENTINEL");
    symlinkSync(join(root,"Hardware.md"),join(root,"Link.md"));
    const read=createDungeonFileSearch({root,rootNotes:{},secretCheck:s=>s.includes("SECRET_SENTINEL")});
    const before=read.directory();
    assert.deepEqual(before,{paths:["Shared/Hardware.md"],omitted:0,unavailable:0});
    writeFileSync(join(root,"Hardware.md"),"# Changed\nDifferent body");
    assert.deepEqual(read.directory(),before);
    writeFileSync(join(root,"Hardware.md"),"---\nstatus: revoked\n---\n# Gone");
    assert.deepEqual(read.directory().paths,[]);
    for(let i=0;i<180;i++)writeFileSync(join(root,"Note-"+i+"-"+("x".repeat(80))+".md"),"# Test");
    const bounded=read.directory();
    assert.ok(bounded.omitted>0);
    assert.equal(bounded.paths.length+bounded.omitted,180);
    assert.ok(Buffer.byteLength(JSON.stringify(bounded))<=8192);
    const controller=new AbortController();controller.abort();
    assert.throws(()=>read.directory(controller.signal),{name:"AbortError"});
  }finally{rmSync(root,{recursive:true,force:true});}
});
