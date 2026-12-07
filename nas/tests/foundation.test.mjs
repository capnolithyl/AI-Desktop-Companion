import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,symlinkSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createFoundationLoader,parseFoundation,foundationPlan,isFoundationChat} from "../foundation.mjs";
import {openStore} from "../storage.mjs";
import {executeNasTurn} from "../turn.mjs";

const note=(kind,body)=>["---","memory_type: "+kind,"status: approved","updated: 2026-12-03","retrieval: startup","scope: private","startup: true","auto_index: false","---",body].join("\n");
test("only approved correctly typed Foundation notes load; edits are re-read",()=>{
  const dir=mkdtempSync(join(tmpdir(),"foundation-"));
  try{
    const guardian=join(dir,"g.md"),keeper=join(dir,"k.md");
    writeFileSync(guardian,note("character-foundation","Fictional amber librarian."));
    writeFileSync(keeper,note("owner-foundation","Synthetic owner likes tea."));
    const load=createFoundationLoader({paths:{guardian,keeper}});
    assert.equal(load().keeper,"Synthetic owner likes tea.");
    writeFileSync(keeper,note("owner-foundation","Synthetic owner likes coffee."));
    assert.equal(load().keeper,"Synthetic owner likes coffee.");
    for(const invalid of [
      note("owner-foundation","Test").replace("startup: true",'startup: "true"'),
      note("owner-foundation","Test").replace("auto_index: false","auto_index: true"),
      note("owner-foundation","Test").replace("status: approved","status: draft"),
      note("owner-foundation","Test").replace("scope: private","scope: shared"),
      note("owner-foundation","Test").replace("status: approved","status: approved\nstatus: draft"),
      note("owner-foundation","Test").replace("scope: private","scope: private\ntags: no-ai"),
      note("character-foundation","Test")
    ])assert.throws(()=>parseFoundation(invalid,"owner-foundation"));
    writeFileSync(keeper,note("owner-foundation","x".repeat(9000)));
    assert.throws(load,{code:"foundation-unavailable"});
    rmSync(keeper);symlinkSync(guardian,keeper);
    assert.throws(load,{code:"foundation-unavailable"});
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test("Foundation private turn uses one Arli call, no tools, never becomes public again",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="What do you know about me?";
    store.append(chat.id,"user",question);
    let calls=0,loaded=0;const forbidden=()=>{throw Error("Unexpected outbound tool or recall");};
    const config={provider:"arli",model:"synthetic",historyChars:32000};
    const args={store,conversationId:chat.id,question,selected:config,mode:"off",publicAgent:true,
      foundationLoader:()=>{loaded++;return {guardian:"Synthetic character",keeper:"Synthetic owner profile",bytes:42};},
      search:forbidden,read:forbidden,memoryEngine:forbidden,dungeonSearch:forbidden,
      reserve:()=>{},canRequest:()=>true,
      requestModel:async p=>{calls++;assert.equal(p.config.provider,"arli");assert.match(p.system,/Synthetic character/);assert.match(p.system,/Synthetic owner profile/);assert.equal(p.agentTools,undefined);assert.equal(isFoundationChat(store.db,chat.id),true);return "Synthetic reply";}};
    const r=await executeNasTurn(args);
    assert.equal(r.answer,"Synthetic reply");assert.equal(r.researched.foundationUsed,true);
    assert.equal(calls,1);assert.equal(loaded,1);
    for(const [provider,mode,enabled] of [["nvidia","off",true],["arli","strict",true],["arli","off",false]])
      assert.throws(()=>foundationPlan(store.db,chat.id,{provider,mode,enabled}),{code:"foundation-private-chat"});
    const other=store.newConversation();
    assert.equal(foundationPlan(store.db,other.id,{provider:"arli",mode:"strict",enabled:true}),false);
    assert.throws(()=>foundationPlan(store.db,other.id,{provider:"nvidia",mode:"off",enabled:true}),{code:"foundation-provider"});
    store.append(chat.id,"user","Unique private marker zebravault.");
    store.append(chat.id,"assistant","Private reply.");
    assert.deepEqual(store.library.recallDialogue("zebravault"),[]);
  }finally{store.db.close();}
});
test("failed model call preserves chat boundary",async()=>{
  const store=openStore(":memory:");
  try{
    const c=store.newConversation();store.append(c.id,"user","Test");
    await assert.rejects(executeNasTurn({store,conversationId:c.id,question:"Test",selected:{provider:"arli",historyChars:32000},mode:"off",
      foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),reserve:()=>{},requestModel:async()=>{throw Error("Synthetic failure");}}),/Synthetic failure/);
    assert.equal(isFoundationChat(store.db,c.id),true);
  }finally{store.db.close();}
});
