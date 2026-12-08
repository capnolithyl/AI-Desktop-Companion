import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readdirSync,readFileSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openStore} from "../storage.mjs";
import {markFoundationChat} from "../foundation.mjs";
import {createDungeonProposals} from "../dungeon-proposals.mjs";
import {executeNasTurn} from "../turn.mjs";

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
