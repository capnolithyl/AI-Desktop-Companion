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
