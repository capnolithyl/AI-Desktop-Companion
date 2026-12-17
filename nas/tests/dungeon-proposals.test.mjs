import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readdirSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openStore} from "../storage.mjs";
import {markFoundationChat} from "../foundation.mjs";
import {createDungeonProposals} from "../dungeon-proposals.mjs";
import {executeNasTurn} from "../turn.mjs";
import {makeServer} from "../server.mjs";
import {providerSettings} from "../provider-settings.mjs";

test("drafts cannot write before exact owner approval; private only; never overwrite",()=>{
  const store=openStore(":memory:"),dir=mkdtempSync(join(tmpdir(),"mikan-proposals-"));
  try{
    const chat=store.newConversation(),service=createDungeonProposals({db:store.db,outputRoot:dir,secretCheck:v=>v.includes("PRIVATE_SECRET")});
    const note={title:"Canon card",reason:"Owner asked",markdown:"# Canon\nFictional character."};
    assert.throws(()=>service.stage(chat.id,[note]),{status:403});
    markFoundationChat(store.db,chat.id);
    for(const bad of [{...note,title:"../escape"},{...note,markdown:"---\nscope: shared\n---\n# Note"},{...note,markdown:"PRIVATE_SECRET"}])assert.throws(()=>service.stage(chat.id,[bad]),{status:400});
    service.stage(chat.id,[note]);service.stage(chat.id,[note]);
    const [item]=service.list().items;assert.equal(service.list().items.length,1);
    assert.equal(item.status,"pending");assert.deepEqual(readdirSync(dir),[]);
    assert.throws(()=>service.review({id:item.id,digest:item.digest,action:"approve"}),{status:400});
    assert.throws(()=>service.review({id:item.id,digest:"a".repeat(64),action:"approve",confirm:true}),{status:409});
    const dest=join(dir,item.filename);
    writeFileSync(dest,"existing");
    assert.throws(()=>service.review({id:item.id,digest:item.digest,action:"approve",confirm:true}),{status:409});
    assert.equal(readFileSync(dest,"utf8"),"existing");
    rmSync(dest);
    const after=service.review({id:item.id,digest:item.digest,action:"approve",confirm:true});
    assert.equal(after.items[0].status,"approved");
    assert.equal(readFileSync(dest,"utf8"),item.markdown);
    assert.match(item.markdown,/scope: private/);assert.match(item.markdown,/auto_index: false/);
    assert.throws(()=>service.review({id:item.id,digest:item.digest,action:"approve",confirm:true}),{status:409});
    service.stage(chat.id,[{...note,title:"Reject",markdown:"# Different"}]);
    const pending=service.list().items.find(x=>x.status==="pending");
    service.review({id:pending.id,digest:pending.digest,action:"reject",confirm:true});
    assert.deepEqual(readdirSync(dir),[item.filename]);
    service.dismiss(item.id);assert.equal(readFileSync(dest,"utf8"),item.markdown);
  }finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test("private agent can stage a requested draft but cannot approve or publish it",async()=>{
  const store=openStore(":memory:"),dir=mkdtempSync(join(tmpdir(),"mikan-proposals-"));
  try{
    const chat=store.newConversation(),question="Draft a canon card and submit for review";
    store.append(chat.id,"user",question);
    const service=createDungeonProposals({db:store.db,outputRoot:dir});let calls=0;
    const result=await executeNasTurn({store,conversationId:chat.id,question,mode:"off",selected:{provider:"arli",model:"test",historyChars:32000},foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),dungeonPropose:drafts=>service.stage(chat.id,drafts),reserve:()=>{},canRequest:()=>true,requestModel:async p=>{
      calls++;assert.deepEqual(p.agentTools.map(t=>t.function.name),["propose_dungeon_notes"]);
      if(calls===1)return {content:"",toolCalls:[{id:"draft",type:"function",function:{name:"propose_dungeon_notes",arguments:JSON.stringify({drafts:[{title:"Canon",reason:"Requested",markdown:"# Canon"}]})}}]};
      assert.match(JSON.stringify(p.history),/pending owner review/);
      assert.equal(p.agentToolChoice,"none");
      return {content:"Draft awaiting review.",toolCalls:[]};
    }});
    assert.equal(result.answer,"Draft awaiting review.");assert.equal(service.list().items[0].status,"pending");assert.deepEqual(readdirSync(dir),[]);
  }finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});

test("proposal API requires bearer auth and explicit digest approval",async()=>{
  const store=openStore(":memory:"),dir=mkdtempSync(join(tmpdir(),"mikan-proposals-api-"));
  const key="01234567890123456789012345678901";
  const config={provider:"arli",model:"test",key:"synthetic-test-key"};
  const models=providerSettings({initial:config,env:{MIKAN_INFERENCE_PROVIDER_LOCK:"arli"},db:store.db});
  const service=createDungeonProposals({db:store.db,outputRoot:dir});
  const chat=store.newConversation();markFoundationChat(store.db,chat.id);
  service.stage(chat.id,[{title:"Test",reason:"Requested",markdown:"# Note"}]);
  const item=service.list().items[0];
  const server=makeServer({store,key,config,models,dungeonProposals:service,foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2})});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const url="http://127.0.0.1:"+server.address().port+"/api/dungeon-proposals";
  const headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const post=body=>fetch(url,{method:"POST",headers,body:JSON.stringify(body)});
  try{
    assert.equal((await fetch(url)).status,401);
    assert.equal((await fetch(url,{headers})).status,200);
    assert.equal((await post({id:item.id,digest:item.digest,action:"approve"})).status,400);
    assert.deepEqual(readdirSync(dir),[]);
    assert.equal((await post({id:item.id,digest:item.digest,action:"approve",confirm:true})).status,200);
    assert.equal(readFileSync(join(dir,item.filename),"utf8"),item.markdown);
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test("ordinary project question can use whole notes without explicitly requesting vault access",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="What should we tackle next on Runagaldr?";
    store.append(chat.id,"user",question);
    let calls=0,reads=0;
    const result=await executeNasTurn({store,conversationId:chat.id,question,mode:"off",selected:{provider:"arli",model:"test",historyChars:32000},foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),reserve:()=>{},canRequest:()=>true,
      dungeonFiles:(query,signal,scope)=>{reads++;assert.equal(query,"Runagaldr");assert.equal(scope.all,false);return {notes:[{path:"Shared/Runagaldr.md",content:"# Next step\nEditorial queue"}],returnedFiles:1,omittedFiles:0,unavailableFiles:0};},
      requestModel:async p=>{calls++;assert.match(p.system,/even if they never mention Obsidian/);if(calls===1)return {content:"",toolCalls:[{id:"read",type:"function",function:{name:"read_dungeon",arguments:JSON.stringify({query:"Runagaldr",scope:"relevant"})}}]};assert.match(JSON.stringify(p.history),/Editorial queue/);return {content:"The editorial queue.",toolCalls:[]};}
    });
    assert.equal(result.answer,"The editorial queue.");assert.equal(reads,1);assert.equal(calls,2);
  }finally{store.db.close();}
});

test("human filenames are stable, case-insensitive collision-safe and preserve legacy pending drafts",()=>{
  const store=openStore(":memory:"),dir=mkdtempSync(join(tmpdir(),"mikan-filenames-"));
  try{
    const chat=store.newConversation();markFoundationChat(store.db,chat.id);
    const service=createDungeonProposals({db:store.db,outputRoot:dir});
    const first=service.stage(chat.id,[{title:"Mikan — Working Style",reason:"Requested",markdown:"# Working style"}]).proposals[0];
    assert.equal(first.filename,"Mikan - Working Style.md");
    const second=service.stage(chat.id,[{title:"mikan - working style",reason:"Another draft",markdown:"# Alternative"}]).proposals[0];
    assert.match(second.filename,/^mikan - working style \([a-f0-9]{8}\)\.md$/);
    writeFileSync(join(dir,"Canon.md"),"manual content");
    const third=service.stage(chat.id,[{title:"canon",reason:"Requested",markdown:"# Canon"}]).proposals[0];
    assert.match(third.filename,/^canon \([a-f0-9]{8}\)\.md$/);
    const reserved=service.stage(chat.id,[{title:"CON",reason:"Requested",markdown:"# Note"}]).proposals[0];
    assert.equal(reserved.filename,"Note - CON.md");
    // A pending row staged on the previous version can still be approved.
    const legacy="mikan-mikan-working-style-"+first.id+".md";
    store.db.prepare("UPDATE nas_dungeon_proposals SET filename=? WHERE id=?").run(legacy,first.id);
    const item=service.list().items.find(x=>x.id===first.id);
    service.review({id:item.id,digest:item.digest,action:"approve",confirm:true});
    assert.equal(readFileSync(join(dir,legacy),"utf8"),item.markdown);
    const other=service.list().items.find(x=>x.id===third.id);
    service.review({id:other.id,digest:other.digest,action:"approve",confirm:true});
    assert.equal(readFileSync(join(dir,"Canon.md"),"utf8"),"manual content");
  }finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});

test("Lab records a real model tool call, returns ordinary feedback and discards the draft",async()=>{
  const store=openStore(":memory:"),key="a".repeat(64);
  const config={provider:"arli",model:"test",key:"synthetic-test-key"};
  const models=providerSettings({initial:config,env:{MIKAN_INFERENCE_PROVIDER_LOCK:"arli"},db:store.db});
  const service=createDungeonProposals({db:store.db});
  let calls=0;
  const server=makeServer({store,key,config,models,dungeonProposals:service,
    foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),
    generate:async p=>{
      assert.ok(p.agentTools.some(t=>t.function.name==="propose_dungeon_notes"));
      if(++calls===1)return {content:"",toolCalls:[{id:"draft",type:"function",function:{
        name:"propose_dungeon_notes",arguments:JSON.stringify({drafts:[{title:"Canon",reason:"Requested",markdown:"# Canon"}]})}}]};
      assert.match(JSON.stringify(p.history),/pending owner review/);
      assert.doesNotMatch(JSON.stringify(p.history),/brain lab|dry run|rolled back/i);
      return {content:"Draft awaiting review.",toolCalls:[]};
    }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const post=(path,body)=>fetch("http://127.0.0.1:"+server.address().port+"/api/"+path,{
    method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(body)});
  try{
    const {id}=await (await post("brain-lab/chat",{})).json();
    const text=await (await post("chat",{conversationId:id,text:"Draft a canon card and submit for review"})).text();
    assert.match(text,/event: done/);
    const report=JSON.parse(text.split("event: lab-report\ndata: ")[1].split("\n")[0]);
    assert.equal(report.memoryAttempts[0].source,"model");
    assert.equal(report.memoryAttempts[0].blocked,true);
    assert.equal(report.memoryAttempts[0].drafts[0].title,"Canon");
    assert.equal(calls,2);
    assert.equal(service.list().items.length,0);
    assert.equal(store.conversations().length,0);
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});
