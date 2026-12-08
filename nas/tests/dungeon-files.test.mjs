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
      return {toolCalls:[],content:"Beholder answer."};
    }});
    assert.equal(result.researched.foundationUsed,true);assert.equal(result.researched.dungeonUsed,true);assert.equal(reads,1);assert.equal(calls,2);
    assert.doesNotMatch(JSON.stringify(event),/FULL_PRIVATE_MARKDOWN/);
    store.append(chat.id,"assistant",result.answer);store.append(chat.id,"user","Which model now?");
    await executeNasTurn({...args,question:"Which model now?",selected:{provider:"arli",model:"Model-B",historyChars:32000},requestModel:async p=>{
      assert.match(p.system,/Model-B/);assert.doesNotMatch(p.system,/Model-A/);return {toolCalls:[],content:"Model B."};
    }});
    assert.equal(reads,1);
  }finally{store.db.close();}
});
