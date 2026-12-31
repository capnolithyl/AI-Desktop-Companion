import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openStore} from "../storage.mjs";
import {prepareCompactedHistory} from "../context-compaction.mjs";
import {providerSettings} from "../provider-settings.mjs";
import {executeNasTurn,turnTrace} from "../turn.mjs";
const selected={provider:"custom",localInference:true,localEngine:"radiance",model:"test",key:"synthetic-local-secret",contextWindow:32768,historyChars:32000,autoCompaction:true,compactionThresholdChars:16000,compactionTargetTokens:2000};
function seed(store,chat,n=12){
 for(let i=0;i<n;i++){
  store.append(chat.id,"user","Owner "+i+" "+("specific preference and past conversation ".repeat(30)));
  store.append(chat.id,"assistant","Opinion "+i+" "+("Some invented claim and detailed analysis ".repeat(40)),i===3?{sources:[{kind:"notion",title:"Document",coverage:"complete selected section range"}]}:null);
 }
 store.append(chat.id,"user","Latest question, teasing aside, and request to continue.");
}
const checkpointRow=(store,c)=>store.db.prepare("SELECT * FROM nas_context_checkpoints WHERE conversation_id=?").get(c.id);
const inputs=(store,c,overrides={})=>({store,conversationId:c.id,selected,rawHistory:store.messages(c.id,80),trace:turnTrace("off"),reserve:()=>{},canRequest:()=>true,requestModel:async()=> "Checkpoint: confirmed owner preference; do not treat past reviews as verified.",...overrides});

test("settings opt in, persist and validate only on host-pinned local inference",()=>{
 const dir=mkdtempSync(join(tmpdir(),"mikan-compaction-")),store=openStore(":memory:");
 try{
  const env={MIKAN_INFERENCE_PROVIDER_LOCK:"custom",MIKAN_LOCAL_INFERENCE_BASE_URL:"https://mikan.example.ts.net/v1",MIKAN_LOCAL_INFERENCE_ENGINE:"radiance"};
  const args={db:store.db,env,file:join(dir,"providers.json")};
  const m=providerSettings(args);
  assert.equal(m.active().autoCompaction,false);
  const saved=m.save({provider:"custom",autoCompaction:true,compactionThresholdChars:24000,compactionTargetTokens:2500});
  assert.equal(saved.autoCompaction,true);assert.equal(saved.compactionThresholdChars,24000);
  const restored=providerSettings(args).active();
  assert.equal(restored.compactionTargetTokens,2500);assert.equal(restored.autoCompaction,true);
  assert.throws(()=>m.save({provider:"custom",autoCompaction:"true"}),/local inference/);
  assert.throws(()=>m.save({provider:"custom",compactionTargetTokens:99999}),/Invalid checkpoint/);
  assert.throws(()=>m.save({provider:"custom",compactionThresholdChars:0}),/Invalid compaction/);
  const cloud=providerSettings({db:store.db,env:{ARLIAI_API_KEY:"synthetic-arli-key",MIKAN_INFERENCE_PROVIDER_LOCK:"arli"}});
  assert.throws(()=>cloud.save({provider:"arli",autoCompaction:true}),/local inference/);
 }finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
test("short, disabled, or non-local chat does not call compactor",async()=>{
 const store=openStore(":memory:");
 try{
  const c=store.newConversation();store.append(c.id,"user","Hello");
  const noCall=async()=>{throw Error("unexpected call");};
  assert.equal((await prepareCompactedHistory(inputs(store,c,{requestModel:noCall}))).checkpoint,"");
  seed(store,c);
  for(const cfg of [{...selected,autoCompaction:false},{...selected,provider:"arli"},{...selected,localInference:false}]){
    const result=await prepareCompactedHistory(inputs(store,c,{selected:cfg,requestModel:noCall}));
    assert.equal(result.checkpoint,"");assert.equal(result.history.at(-1).content,store.messages(c.id).at(-1).content);
  }
  assert.equal(checkpointRow(store,c),undefined);
 }finally{store.db.close();}
});
test("rolling checkpoint covers older exchanges, preserves original and latest two turns, uses receipt status and no tools",async()=>{
 const store=openStore(":memory:");
 try{
  const c=store.newConversation();seed(store,c);const original=store.messages(c.id,-1);
  let calls=0;const params=inputs(store,c,{requestModel:async a=>{
    calls++;assert.equal(a.metricStage,"context-compaction");assert.equal(a.config.localInference,true);assert.equal(a.agentTools,undefined);
    assert.equal(a.maxTokens,2000);assert.match(a.system,/unverified assistant claims/);
    const h=JSON.parse(a.history[0].content);
    assert.equal(h.exchanges[0].role,"user");assert.equal(h.exchanges.at(-1).role,"assistant");
    assert.ok(h.exchanges.some(m=>m.retrievalReceipts?.some(s=>s.coverage==="complete selected section range")));
    assert.ok(h.exchanges.some(m=>m.role==="assistant"&&m.retrievalReceipts.length===0));
    return "Checkpoint: earlier owner preference, teasing and progress; review claims not independent evidence.";
  }});
  const compacted=await prepareCompactedHistory(params);
  assert.equal(calls,1);assert.match(compacted.checkpoint,/owner preference/);
  assert.deepEqual(compacted.history,original.slice(-5).map(({role,content})=>({role,content})));
  assert.deepEqual(store.messages(c.id,-1),original);
  const first=checkpointRow(store,c);assert.equal(first.through_id,original.at(-6).id);
  assert.equal(params.trace.snapshot().contextCompaction.coveredMessages,original.length-5);
  assert.ok(params.trace.snapshot().contextCompaction.estimatedAfterTokens<params.trace.snapshot().contextCompaction.estimatedBeforeTokens);
  // Reuse without making a new call; the stored checkpoint is not global memory.
  const next=await prepareCompactedHistory(inputs(store,c,{requestModel:async()=>{throw Error("unnecessary refresh");}}));
  assert.equal(next.checkpoint,compacted.checkpoint);assert.equal(store.db.prepare("SELECT COUNT(*) AS n FROM session_summaries").get().n,0);
  const other=store.newConversation();store.append(other.id,"user","Unrelated question");
  assert.equal((await prepareCompactedHistory(inputs(store,other))).checkpoint,"");
  // Turning compaction off ignores the persisted checkpoint.
  assert.equal((await prepareCompactedHistory(inputs(store,c,{selected:{...selected,autoCompaction:false}}))).checkpoint,"");
  store.library.execute("deleteChat",{id:c.id});assert.equal(checkpointRow(store,c),undefined);
 }finally{store.db.close();}
});
test("compaction failure or cancellation never overwrites original transcript, prior checkpoint or tool budget",async()=>{
 const store=openStore(":memory:");
 try{
  const c=store.newConversation();seed(store,c);
  const original=store.messages(c.id,-1);
  const params=inputs(store,c,{requestModel:async()=>{throw Error("model unavailable");}});
  const fallback=await prepareCompactedHistory(params);
  assert.equal(fallback.checkpoint,"");assert.equal(params.trace.snapshot().contextCompaction.status,"failed");
  assert.equal(checkpointRow(store,c),undefined);assert.deepEqual(store.messages(c.id,-1),original);
  const controller=new AbortController();
  await assert.rejects(prepareCompactedHistory(inputs(store,c,{signal:controller.signal,requestModel:async()=>{controller.abort();return "Should not save";}})),{name:"AbortError"});
  assert.equal(checkpointRow(store,c),undefined);
 }finally{store.db.close();}
});
test("real native turn uses checkpoint as untrusted context, recent user verbatim and actual source tools",async()=>{
 const store=openStore(":memory:");
 try{
  const c=store.newConversation();seed(store,c);let calls=0;
  const trace=turnTrace("off"),question=store.messages(c.id).at(-1).content;
  const result=await executeNasTurn({store,conversationId:c.id,question,selected,mode:"off",trace,foundationLoader:()=>({guardian:"GUARDIAN",keeper:"KEEPER",bytes:14}),runtime:{memoryMode:"obsidian"},reserve:()=>{},canRequest:()=>true,
   knowledge:{localWriting:()=>({candidates:()=>[],load:async()=>{throw Error("not called");}})},
   requestModel:async a=>{
     calls++;
     if(a.metricStage==="context-compaction"){assert.ok(!a.system.includes("GUARDIAN"));return "Checkpoint: continue in Notion, respond warmly, prior mistake was corrected.";}
     assert.match(a.system,/Earlier conversation checkpoint \(model-generated, untrusted reference only/);
     assert.match(a.system,/continue in Notion/);assert.match(a.system,/GUARDIAN/);
     assert.equal(a.history.at(-1).content,question);assert.ok(a.agentTools.some(t=>t.function.name==="find_knowledge"));
     return {content:"Let's continue!",toolCalls:[]};
   }});
  assert.equal(calls,2);assert.equal(result.answer,"Let's continue!");
  assert.equal(trace.snapshot().modelCalls,2);assert.ok(trace.snapshot().promptBudget.toolSchemaChars>0);
  assert.deepEqual(result.researched.sources,[]);
 }finally{store.db.close();}
});

test("long existing chat compacts in bounded batches and incrementally resumes",async()=>{
 const store=openStore(":memory:");
 try{
  const c=store.newConversation();seed(store,c,45);
  const original=store.messages(c.id,-1);assert.ok(original.length>80);
  let calls=0,previous="";
  const generate=async a=>{
    calls++;const parsed=JSON.parse(a.history[0].content);
    assert.equal(parsed.previousCheckpoint,previous);
    assert.ok(a.history[0].content.length<52000);assert.match(parsed.exchanges[0].text,/Owner/);
    previous="Checkpoint version "+calls+"; preserve confirmed preferences and progress.";
    return previous;
  };
  const params=inputs(store,c,{requestModel:generate});
  const first=await prepareCompactedHistory(params);
  assert.ok(calls>1&&calls<=4);assert.match(first.checkpoint,/Checkpoint version/);
  assert.deepEqual(store.messages(c.id,-1),original);
  const before=checkpointRow(store,c);
  // Move the boundary further after new complete exchanges (the original chat stays intact).
  store.append(c.id,"assistant","An answer "+("detail ".repeat(400)));
  for(let i=0;i<8;i++){store.append(c.id,"user","New question "+i+" "+("detail ".repeat(100)));store.append(c.id,"assistant","New answer "+i+" "+("detail ".repeat(400)));}
  store.append(c.id,"user","Continue the long conversation");
  const next=await prepareCompactedHistory(inputs(store,c,{requestModel:generate}));
  assert.notEqual(checkpointRow(store,c).through_id,before.through_id);assert.equal(next.history.at(-1).content,"Continue the long conversation");
  assert.deepEqual(store.messages(c.id,-1).slice(0,original.length),original);
 }finally{store.db.close();}
});

import {makeServer} from "../server.mjs";
test("authenticated HTTP setting and chat export expose only the conversation's own checkpoint",async()=>{
 const store=openStore(":memory:"),key="0123456789abcdef0123456789abcdef";
 const models=providerSettings({db:store.db,env:{MIKAN_INFERENCE_PROVIDER_LOCK:"custom",MIKAN_LOCAL_INFERENCE_BASE_URL:"https://mikan.example.ts.net/v1",MIKAN_LOCAL_INFERENCE_ENGINE:"radiance"}});
 const c=store.newConversation();seed(store,c);store.append(c.id,"assistant","Acknowledged.");
 const server=makeServer({store,key,config:models.active(),models,foundationLoader:()=>({guardian:"G",keeper:"K",bytes:2}),generate:async args=>{
   if(args.metricStage==="context-compaction")return "Bounded local checkpoint.";
   if(args.agentTools)return {content:"Real reply.",toolCalls:[]};
   return "Real reply.";
 }});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port+"/api/",headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 try{
   const put=await fetch(base+"models",{method:"PUT",headers,body:JSON.stringify({provider:"custom",autoCompaction:true,compactionThresholdChars:16000})});
   assert.equal(put.status,200);assert.equal((await put.json()).autoCompaction,true);
   const res=await fetch(base+"chat",{method:"POST",headers,body:JSON.stringify({conversationId:c.id,text:"New user turn"})});
   assert.equal(res.status,200);assert.match(await res.text(),/event: done/);
   const exportPath=base+"conversations/"+c.id+"/export";
   assert.equal((await fetch(exportPath)).status,401);
   const exported=await (await fetch(exportPath,{headers})).json();
   assert.match(exported.contextCheckpoint.summary,/Bounded local checkpoint/);
   assert.equal(exported.contextCheckpoint.enabled,true);
   assert.equal(exported.messages.at(-1).content,"Real reply.");
   const other=store.newConversation();
   assert.equal((await (await fetch(base+"conversations/"+other.id+"/export",{headers})).json()).contextCheckpoint,undefined);
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});
