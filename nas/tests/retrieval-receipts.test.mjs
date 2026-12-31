import test from "node:test";
import assert from "node:assert/strict";
import {retrievalSummary} from "../../src/web/nas-retrieval.ts";
const result=entries=>retrievalSummary(entries);
test("per-reply reads report the evidence actually recorded, not sticky Dungeon state or assistant prose",()=>{
  assert.deepEqual(result({dungeonUsed:true,retrievalEvents:[]}).labels,[]);
  assert.deepEqual(result({sources:[{title:"Chapter Four",kind:"notion",coverage:"complete cached page"}]}).labels,["Notion · 1 complete read"]);
  assert.deepEqual(result({sources:[{kind:"notion",coverage:"linked scene metadata"}]}).labels,["Notion · metadata only"]);
  assert.deepEqual(result({sources:[{kind:"notion",coverage:"ordered partial section range"}]}).labels,["Notion · 1 partial/other read"]);
  assert.deepEqual(result({retrievalEvents:[{tool:"find_knowledge",count:5,status:"completed"}]}).labels,["Knowledge lookup only"]);
});
test("whole notes, excerpts, previews and earlier evidence are distinctly labeled",()=>{
  const data=result({retrievalEvents:[{tool:"read_dungeon",count:2,status:"completed"},{tool:"search_dungeon",count:3,status:"completed"}],sources:[{kind:"preview"},{kind:"page",priorTurn:true}]});
  assert.deepEqual(data.labels,["Dungeon · 2 notes, 3 excerpts","Web · 1 preview","Earlier web evidence"]);
  assert.deepEqual(data.details,["Dungeon whole-note read · 2 complete notes","Dungeon excerpt search · 3 excerpts"]);
});
test("failed or empty operations never claim source content",()=>{
  assert.deepEqual(result({retrievalEvents:[{tool:"read_dungeon",count:0,status:"unsuccessful"},{tool:"search_web",count:0,status:"completed"}]}).labels,["No source content retrieved"]);
  assert.deepEqual(result(undefined).labels,[]);
});

import {makeServer} from "../server.mjs";
import {openStore} from "../storage.mjs";
import {researchSettings} from "../research.mjs";
test("NAS chat persists actual retrieval and separates prior evidence from a new no-tool answer",async()=>{
  const store=openStore(":memory:"),key="01234567890123456789012345678901";
  const research=researchSettings(store.db);research.save("simple");
  let modelCalls=0,searches=0;
  const server=makeServer({store,key,research,config:{provider:"cerebras",model:"gpt-oss-120b",key:"synthetic-cerebras-key"},
    search:async()=>{searches++;return [{url:"https://example.org/",title:"Example",kind:"preview",content:"Public evidence",publishedDate:null}];},
    generate:async()=>++modelCalls===1?{content:"",toolCalls:[{id:"1",type:"function",function:{name:"search_web",arguments:'{"query":"example source"}'}}]}:{content:"I read the whole thing.",toolCalls:[]}});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  try{
    const c=store.newConversation(),url="http://127.0.0.1:"+server.address().port+"/api/chat";
    const send=async text=>{
      const response=await fetch(url,{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({conversationId:c.id,text})});
      const stream=await response.text();assert.match(stream,/event: done/);
      const saved=store.messages(c.id).at(-1);
      assert.equal(saved.role,"assistant");
      assert.ok(stream.includes(JSON.stringify(saved.inference.retrievalEvents)));
      return saved.inference;
    };
    const first=await send("Find example sources");
    assert.deepEqual(first.retrievalEvents,[{tool:"search_web",count:1,status:"completed"}]);
    assert.deepEqual(result(first).labels,["Web · 1 preview"]);
    const later=await send("Read something else");
    assert.deepEqual(later.retrievalEvents,[]);
    assert.deepEqual(result(later).labels,["Earlier web evidence"]);
    assert.equal(searches,1);
    assert.doesNotMatch(JSON.stringify(first.retrievalEvents),/Public evidence|example source/);
  }finally{await new Promise(resolve=>server.close(resolve));store.db.close();}
});
