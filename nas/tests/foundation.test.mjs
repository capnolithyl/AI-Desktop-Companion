import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,symlinkSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createFoundationLoader,parseFoundation,foundationPlan,isFoundationChat,foundationOwnerCaptureAllowed} from "../foundation.mjs";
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
      search:forbidden,read:forbidden,memoryEngine:forbidden,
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

test("private Foundation agent restores local recall but blocks model queries to public or external tools",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="What is my favorite fictional project?";
    store.append(chat.id,"user","Earlier owner message.");
    store.append(chat.id,"assistant","PRIVATE_PREVIOUS_ASSISTANT");
    store.append(chat.id,"user",question);
    let calls=0,memoryCalls=0,dungeonCalls=0;
    const events=[],forbidden=()=>{throw Error("Unexpected external operation");};
    const tool=(name,args,id)=>({id,type:"function",function:{name,arguments:JSON.stringify(args)}});
    const result=await executeNasTurn({
      store,conversationId:chat.id,question,selected:{provider:"arli",model:"test",historyChars:32000},mode:"off",
      foundationLoader:()=>({guardian:"PRIVATE_GUARDIAN",keeper:"PRIVATE_KEEPER",bytes:30}),
      reserve:()=>{},canRequest:()=>true,activity:event=>events.push(event),
      search:forbidden,read:forbidden,knowledge:{candidates:forbidden,load:forbidden},memoryEngine:forbidden,
      privateMemoryEngine:async args=>{
        memoryCalls++;
        assert.equal(args.question,question);
        assert.ok(args.history.every(m=>m.role==="user"));
        assert.doesNotMatch(JSON.stringify(args.history),/PRIVATE_PREVIOUS_ASSISTANT/);
        return {text:"Synthetic recalled project",ids:[],auditLines:["PRIVATE_RECALL_AUDIT"],engine:"hindsight"};
      },
      dungeonSearch:async query=>{
        dungeonCalls++;assert.equal(query,question);
        return {excerpts:[{text:"Synthetic indexed note"}]};
      },
      requestModel:async args=>{
        calls++;
        assert.equal(args.config.provider,"arli");
        assert.match(args.system,/PRIVATE_GUARDIAN/);assert.match(args.system,/PRIVATE_KEEPER/);
        assert.match(args.system,/inhabit your personality/);assert.match(args.system,/endearments naturally/);
        assert.deepEqual(args.agentTools.map(t=>t.function.name),["recall_memory","search_dungeon"]);
        assert.equal(isFoundationChat(store.db,chat.id),true);
        if(calls===1)return {toolCalls:[
          tool("search_web",{query:"PRIVATE_KEEPER"},"web"),
          tool("find_knowledge",{query:"PRIVATE_KEEPER"},"notion"),
          tool("recall_memory",{query:"PRIVATE_KEEPER",scope:"owner"},"memory"),
          tool("recall_memory",{query:"PRIVATE_GUARDIAN",scope:"editable"},"duplicate"),
          tool("search_dungeon",{query:"PRIVATE_GUARDIAN"},"dungeon")
        ],content:""};
        const transcript=JSON.stringify(args.history);
        assert.match(transcript,/Synthetic recalled project/);
        assert.match(transcript,/Synthetic indexed note/);
        assert.match(transcript,/already searched/);
        return {toolCalls:[],content:"Sweetheart, here is the project."};
      }
    });
    assert.equal(calls,2);assert.equal(memoryCalls,1);assert.equal(dungeonCalls,1);
    assert.equal(result.researched.foundationUsed,true);assert.equal(result.researched.dungeonUsed,true);
    assert.equal(result.memory.engine,"hindsight");assert.deepEqual(result.memory.auditLines,[]);
    assert.doesNotMatch(JSON.stringify(events),/PRIVATE_GUARDIAN|PRIVATE_KEEPER|PRIVATE_RECALL_AUDIT/);
    assert.equal(result.answer,"Sweetheart, here is the project.");
  }finally{store.db.close();}
});
test("private agent with only Dungeon configured does not fall back to other memory engines",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="Hello!";
    store.append(chat.id,"user",question);
    const forbidden=()=>{throw Error("Unexpected recall");};let calls=0;
    const result=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"arli",historyChars:32000},mode:"off",
      foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),dungeonSearch:forbidden,memoryEngine:forbidden,reserve:()=>{},canRequest:()=>true,
      requestModel:async args=>{calls++;assert.deepEqual(args.agentTools.map(t=>t.function.name),["search_dungeon"]);return {toolCalls:[],content:"Hi, honey!"};}
    });
    assert.equal(calls,1);assert.equal(result.memory.engine,"foundation-only");
  }finally{store.db.close();}
});

 test("opt-in approved private search combines public previews with Dungeon without enabling ordinary web tools",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="Compare my documented hardware with a public model. Request my approval before searching. If I deny the request, do not search.";
    store.append(chat.id,"user",question);
    let calls=0,approved=0;const forbidden=()=>{throw Error("unexpected public web operation");};
    const tool=(name,args,id)=>({id,type:"function",function:{name,arguments:JSON.stringify(args)}});
    const r=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"arli",model:"test",historyChars:32000},mode:"off",
      foundationLoader:()=>({guardian:"PRIVATE_GUARDIAN",keeper:"PRIVATE_KEEPER",bytes:30}),
      reserve:()=>{},canRequest:()=>true,search:forbidden,read:forbidden,
      dungeonFiles:async()=>({returnedFiles:1,omittedFiles:0,unavailableFiles:0,files:[{markdown:"PRIVATE_HARDWARE"}]}),
      privateSearch:async query=>{approved++;assert.equal(query,"public model requirements");return {status:"completed",results:[{url:"https://example.com/model",title:"Public model",content:"Public requirements"}]};},
      requestModel:async args=>{
        calls++;assert.match(args.system,/PRIVATE_KEEPER/);assert.equal(isFoundationChat(store.db,chat.id),true);
        const names=args.agentTools.map(t=>t.function.name);assert.ok(!names.includes("search_web")&&!names.includes("read_webpage"));
        if(calls===1){assert.ok(names.includes("request_public_search"));assert.match(args.system,/ordinary tools disabled; one owner-approved search proposal available/);assert.match(args.system,/Tools offered for this turn: [^\n]*request_public_search/);assert.match(args.system,/If the owner actually asks not to search, do not propose one/);return {toolCalls:[tool("read_dungeon",{query:"hardware"},"d"),tool("request_public_search",{query:"public model requirements"},"s"),tool("search_web",{query:"PRIVATE_KEEPER"},"blocked")],content:""};}
        assert.match(JSON.stringify(args.history),/PRIVATE_HARDWARE/);assert.match(JSON.stringify(args.history),/Public requirements/);
        assert.ok(!names.includes("request_public_search"));return {toolCalls:[],content:"Compared private hardware to public preview [1]."};
      }});
    assert.equal(approved,1);assert.equal(calls,2);assert.equal(r.researched.foundationUsed,true);assert.equal(r.researched.dungeonUsed,true);assert.equal(r.researched.local,true);assert.equal(r.researched.sources[0].url,"https://example.com/model");
  }finally{store.db.close();}
});

test("private search denial is conveyed as denial, not empty search results",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="Find public hardware specs with my approval.";
    store.append(chat.id,"user",question);
    let calls=0,requests=0;
    const forbidden=()=>{throw Error("Unexpected public network operation");};
    const r=await executeNasTurn({store,conversationId:chat.id,question,selected:{provider:"arli",model:"test",historyChars:32000},mode:"off",
      foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),reserve:()=>{},canRequest:()=>true,search:forbidden,read:forbidden,
      privateSearch:async()=>{requests++;return {status:"denied"};},
      requestModel:async args=>{
        calls++;
        const names=(args.agentTools??[]).map(t=>t.function.name);
        assert.ok(!names.includes("search_web")&&!names.includes("read_webpage"));
        if(calls===1){assert.ok(names.includes("request_public_search"));return {toolCalls:[{id:"denied",type:"function",function:{name:"request_public_search",arguments:JSON.stringify({query:"public hardware specs"})}}],content:""};}
        assert.ok(!names.includes("request_public_search"));
        const transcript=JSON.stringify(args.history);
        assert.match(transcript,/The owner denied permission. No public search was executed/);
        assert.match(transcript,/Do not retry this turn/);
        return {toolCalls:[],content:"You denied the search, so I did not search."};
      }});
    assert.equal(requests,1);assert.equal(calls,2);assert.equal(r.researched.sources.length,0);assert.equal(r.researched.foundationUsed,true);
  }finally{store.db.close();}
});

test("private owner capture opt-in is limited to local reference-free completed turns",()=>{
  const base={enabled:true,selected:{provider:"custom",localInference:true},mode:"off",backend:"local",
    prefs:{mode:"hindsight",capture:true},researched:{foundationUsed:true,sources:[]},user:{role:"user"},history:[]};
  assert.equal(foundationOwnerCaptureAllowed(base),true);
  for(const override of [
    {enabled:false},{selected:{provider:"arli"}},{selected:{provider:"custom"}},{mode:"strict"},{backend:"legacy"},
    {prefs:{mode:"sqlite",capture:true}},{prefs:{mode:"hindsight",capture:false}},{user:{role:"assistant"}},
    {user:{role:"user",privateSearchOffered:true}},{researched:{foundationUsed:false}},
    {researched:{foundationUsed:true,truncated:true}},{researched:{foundationUsed:true,dungeonUsed:true}},
    {researched:{foundationUsed:true,sources:[{}]}},{researched:{foundationUsed:true,agentEvidence:[{}]}},
    {history:[{inference:{dungeonUsed:true}}]},{history:[{privateSearchOffered:true}]},
    {history:[{inference:{sources:[{}]}}]},{history:[{inference:{agentEvidence:[{}]}}]}
  ])assert.equal(foundationOwnerCaptureAllowed({...base,...override}),false,JSON.stringify(override));
});

test("local private writing uses Notion handles independently of Obsidian recall",async()=>{
  const store=openStore(":memory:");
  try{
    const chat=store.newConversation(),question="Read the draft";
    store.append(chat.id,"user",question);
    let calls=0;
    const ask=(name,args)=>({content:"",toolCalls:[{id:String(calls),type:"function",function:{name,arguments:JSON.stringify(args)}}]});
    const result=await executeNasTurn({
      store,conversationId:chat.id,question,selected:{provider:"custom",localInference:true,model:"test",historyChars:32000},mode:"off",
      foundationLoader:()=>({guardian:"guardian",keeper:"keeper",bytes:14}),
      runtime:{memoryMode:"obsidian"},reserve:()=>{},canRequest:()=>true,
      knowledge:{localWriting:()=>({
        candidates:()=>[{kind:"notion",id:"draft",title:"Draft"}],
        load:async p=>({...p,content:"A fictional dragon.",coverage:"complete cached page"})
      })},
      requestModel:async args=>{
        calls++;
        if(calls===1){
          assert.deepEqual(args.agentTools.map(t=>t.function.name),["find_knowledge","read_knowledge"]);
          return ask("find_knowledge",{query:"Draft"});
        }
        if(calls===2)return ask("read_knowledge",{id:"draft",scope:"full"});
        assert.match(args.history.at(-1).content,/fictional dragon/);
        return {content:"A dragon.",toolCalls:[]};
      }
    });
    assert.equal(result.memory.engine,"obsidian");
    assert.deepEqual(result.memory.ids,[]);
    assert.equal(result.researched.sources[0].kind,"notion");
  }finally{store.db.close();}
});
