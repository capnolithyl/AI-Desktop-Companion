import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {providerSettings,boundedHistory,inferenceHistory} from "../provider-settings.mjs";
import {generateReply} from "../providers.mjs";

const env={MIKAN_INFERENCE_PROVIDER_LOCK:"custom",MIKAN_LOCAL_INFERENCE_ENGINE:"radiance",MIKAN_LOCAL_INFERENCE_BASE_URL:"https://test.example.ts.net/v1"};
const config={provider:"custom",localInference:true,localEngine:"radiance",model:"qwen4-35b-a3b-iq4r",baseUrl:env.MIKAN_LOCAL_INFERENCE_BASE_URL,key:""};
const args={config,system:"Synthetic instruction",history:[{role:"user",content:"Synthetic prompt"}]};
const tool={type:"function",function:{name:"lookup",description:"Synthetic lookup",parameters:{type:"object",properties:{query:{type:"string"}},required:["query"]}}};
const usage={prompt_tokens:6000,prompt_tokens_details:{cached_tokens:5500},completion_tokens:40,completion_tokens_details:{reasoning_tokens:7}};
const timings={ttft_ms:200,prompt_per_second:250,predicted_per_second:50,arbitrary:"never retain"};
const checkRequest=(url,opts,effort)=>{
  assert.equal(url,config.baseUrl+"/chat/completions");
  assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,undefined);
  assert.equal(JSON.parse(opts.body).reasoning_effort,effort);
  return JSON.parse(opts.body);
};
test("Radiance host profile is opt-in, pinned and reasoning settings persist separately",()=>{
 const db=new DatabaseSync(":memory:"),dir=mkdtempSync(join(tmpdir(),"radiance-settings-")),file=join(dir,"settings.json");
 try{
  const models=providerSettings({env,db,file});
  assert.equal(models.active().model,config.model);
  assert.equal(models.active().reasoningEffort,"none");
  assert.equal(models.view().localEngine,"radiance");
  assert.deepEqual(models.view().reasoningOptions,["none","low","high","xhigh"]);
  for(const patch of [{model:"other"},{baseUrl:"https://public.example.com/v1"},{apiKey:"synthetic-api-key"},{select:true}])assert.throws(()=>models.save({provider:"custom",...patch}),/pinned/);
  assert.throws(()=>models.save({provider:"nvidia",select:true}),/locked to local Radiance/);
  assert.throws(()=>models.save({provider:"custom",reasoningEffort:"medium"}),/Unsupported/);
  models.save({provider:"custom",reasoningEffort:"xhigh"});
  assert.equal(providerSettings({env,db,file}).active().reasoningEffort,"xhigh");
  const strata=providerSettings({env:{...env,MIKAN_LOCAL_INFERENCE_ENGINE:""},db,file});
  assert.equal(strata.view().localEngine,"strata");assert.equal(strata.active().model,"qwen4-35b-a3b-ud-q4_k_xl");
  assert.deepEqual(strata.view().reasoningOptions,[]);assert.equal(strata.active().reasoningEffort,undefined);
  assert.throws(()=>providerSettings({env:{...env,MIKAN_LOCAL_INFERENCE_ENGINE:"other"},db}),/Unsupported/);
  assert.throws(()=>providerSettings({env:{...env,MIKAN_LOCAL_INFERENCE_BASE_URL:"https://public.example.com/v1"},db}),/Tailscale/);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test("Radiance allowlisted model selection persists, stays local and meters the selected model",async()=>{
 const db=new DatabaseSync(":memory:"),dir=mkdtempSync(join(tmpdir(),"radiance-models-")),file=join(dir,"settings.json");
 const gemma="gemma-4-12b-it",qwen=config.model,key="synthetic-radiance-key";
 const multi={...env,MIKAN_LOCAL_INFERENCE_MODEL:gemma,MIKAN_LOCAL_INFERENCE_MODELS:gemma+","+qwen,MIKAN_LOCAL_INFERENCE_API_KEY:key};
 try{
  const models=providerSettings({env:multi,db,file});
  assert.equal(models.active().model,gemma);
  assert.deepEqual(models.view().providers.find(p=>p.provider==="custom").models,[gemma,qwen]);
  assert.ok(!JSON.stringify(models.view()).includes(key));
  for(const patch of [{model:"unknown",select:true},{model:qwen},{model:qwen,select:true,baseUrl:"https://public.example.com/v1"},{model:qwen,select:true,apiKey:"synthetic-new-key"},{model:qwen,select:true,clearKey:true}])assert.throws(()=>models.save({provider:"custom",...patch}),/pinned/);
  assert.throws(()=>models.save({provider:"nvidia",select:true}),/locked to local/);
  models.save({provider:"custom",model:qwen,select:true});
  const reopened=providerSettings({env:multi,db,file});
  assert.equal(reopened.active().model,qwen);
  assert.equal(reopened.active().key,key);
  assert.equal(reopened.active().baseUrl,config.baseUrl);
  assert.equal(reopened.active().localEngine,"radiance");
  assert.equal(await generateReply({...args,config:reopened.active(),fetchImpl:async(url,opts)=>{
    assert.equal(url,config.baseUrl+"/chat/completions");assert.equal(opts.headers.Authorization,"Bearer "+key);
    assert.equal(JSON.parse(opts.body).model,qwen);
    return Response.json({model:qwen,choices:[{message:{content:"Synthetic answer"},finish_reason:"stop"}]});
  }}),"Synthetic answer");
  reopened.recordUsage({provider:"custom",model:qwen,source:"chat",startedAt:Date.now(),usage:{inputTokens:12,outputTokens:3},failed:false});
  assert.equal(reopened.tokenUsage().groups.custom.sources.chat.output,3);
  reopened.save({provider:"custom",model:gemma,select:true});
  assert.equal(reopened.tokenUsage().groups.custom.sources.chat.output,0);
  reopened.save({provider:"custom",model:qwen,select:true});
  assert.equal(providerSettings({env:{...multi,MIKAN_LOCAL_INFERENCE_MODELS:gemma},db,file}).active().model,gemma);
  assert.equal(providerSettings({env:{...multi,MIKAN_LOCAL_INFERENCE_ENGINE:"strata"},db,file}).active().model,gemma);
  for(const bad of ["bad id",key,"a,"])assert.throws(()=>providerSettings({env:{...multi,MIKAN_LOCAL_INFERENCE_MODELS:bad},db}),/allowlist/);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
test("buffered response keeps only final prose and allowlisted engine telemetry",async()=>{
 let actual,stats;
 const answer=await generateReply({...args,config:{...config,reasoningEffort:"low"},onModel:v=>actual=v,onUsage:v=>stats=v,fetchImpl:async(url,opts)=>{
   checkRequest(url,opts,"low");
   return Response.json({model:config.model,choices:[{finish_reason:"stop",message:{content:"Final",reasoning_content:"private",reasoning:"private"}}],usage,timings});
 }});
 assert.equal(answer,"Final");assert.equal(actual,config.model);assert.equal(stats.cachedInputTokens,5500);
 assert.equal(stats.reasoningTokens,7);assert.equal(stats.reasoningEffort,"low");
 assert.deepEqual(stats.engineTiming,{ttftMs:200,prefillTokensPerSecond:250,generationTokensPerSecond:50});
 assert.ok(!JSON.stringify(stats).includes("private"));
});
test("streaming tool fragments are assembled; tool result is passed through ordinary chat",async()=>{
 const events=[
 {model:config.model,choices:[{delta:{reasoning:"hidden",reasoning_content:"hidden"}}]},
 {choices:[{delta:{tool_calls:[{index:0,id:"call_1",type:"function",function:{name:"lookup",arguments:'{"query":'}}]}}]},
 {choices:[{delta:{tool_calls:[{index:0,function:{arguments:'"x"}'}}]}}]},
 {choices:[{delta:{},finish_reason:"tool_calls"}]},
 {choices:[],usage,timings}
 ];
 let stats;
 const first=await generateReply({...args,agentTools:[tool],agentStream:true,onUsage:v=>stats=v,fetchImpl:async(url,opts)=>{
   const body=checkRequest(url,opts,"none");assert.equal(body.stream,true);assert.deepEqual(body.tools,[tool]);
   return new Response(events.map(e=>"data: "+JSON.stringify(e)+"\n\n").join("")+"data: [DONE]\n\n",{headers:{"content-type":"text/event-stream"}});
 }});
 assert.equal(first.content,"");assert.deepEqual(first.toolCalls,[{id:"call_1",type:"function",function:{name:"lookup",arguments:'{"query":"x"}'}}]);
 assert.equal(stats.engineTiming.generationTokensPerSecond,50);
 const result=await generateReply({...args,agentTools:[tool],history:[...args.history,{role:"assistant",content:null,tool_calls:first.toolCalls},{role:"tool",tool_call_id:"call_1",content:"synthetic result"}],fetchImpl:async(url,opts)=>{
   const body=checkRequest(url,opts,"none");assert.equal(body.messages.at(-1).tool_call_id,"call_1");assert.equal(body.messages.at(-1).content,"synthetic result");
   return Response.json({choices:[{finish_reason:"stop",message:{content:"Answered"}}]});
 }});
 assert.equal(result.content,"Answered");
});
test("structured output disables thinking and unsupported effort fails before network",async()=>{
 const result=await generateReply({...args,config:{...config,reasoningEffort:"xhigh"},structuredTool:tool,fetchImpl:async(url,opts)=>{
   const body=checkRequest(url,opts,"none");assert.equal(body.tool_choice,"required");
   return Response.json({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{function:{name:"lookup",arguments:'{"query":"x"}'}}]}}]});
 }});
 assert.equal(result,'{"query":"x"}');
 await assert.rejects(generateReply({...args,agentEffort:"medium",fetchImpl:()=>assert.fail("must not dispatch")}),{code:"unsupported-reasoning-effort"});
});
test("Strata and cloud custom retain existing wire contract",async()=>{
 for(const cfg of [{...config,localEngine:"strata"},{...config,localInference:false,key:"synthetic-key"}]){
  await generateReply({...args,config:cfg,fetchImpl:async(url,opts)=>{
   assert.equal("reasoning_effort" in JSON.parse(opts.body),false);
   return Response.json({choices:[{finish_reason:"stop",message:{content:"OK"}}]});
  }});
 }
});
test("Radiance cancellation propagates without retry or fallback",async()=>{
 const controller=new AbortController();let calls=0;
 const promise=generateReply({...args,signal:controller.signal,fetchImpl:async(url,opts)=>{
  calls++;checkRequest(url,opts,"none");
  return new Promise((_,reject)=>opts.signal.addEventListener("abort",()=>reject(opts.signal.reason),{once:true}));
 }});
 controller.abort();await assert.rejects(promise,{name:"AbortError"});assert.equal(calls,1);
});

import {companionTurn} from "../companion-agent.mjs";

const clockA=new Date("2026-01-02T12:00:00.000Z");
const clockB=new Date("2026-01-03T12:00:00.000Z");
async function captureCompanion({now=clockA,stream=true,selected=config,history=args.history,directory}={}){
 const captured=[],visible=[];
 const trace={measure:(_stage,fn)=>fn(),firstText:()=>{},resetFirstText:()=>{},model:()=>{},usage:()=>{}};
 const result=await companionTurn({
   store:{},conversationId:"synthetic",question:history.at(-1).content,history,rawHistory:history,
   memory:{engine:"obsidian",ids:[],auditLines:[],text:""},profile:{systemPrompt:"Synthetic persona",personality:{},communication:{}},
   selected,mode:"off",reserve:()=>{},canRequest:()=>true,trace,onDelta:v=>visible.push(v),onPreview:v=>visible.push(v),activity:()=>{},
   now,foundation:{guardian:"Synthetic character instructions",keeper:"Synthetic owner reference"},
   dungeonFiles:Object.assign(async()=>assert.fail("no actual tools"),{directory}),runtime:{memoryMode:"obsidian"},streamNative:stream,
   requestModel:request=>generateReply({...request,fetchImpl:async(_url,opts)=>{
     captured.push(JSON.parse(opts.body));
     if(stream){
       return new Response(new ReadableStream({start(controller){
         controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"reasoning_content":"not visible","content":"Answer "}}]}\n\n'));
         assert.equal(visible.length,0);
         controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"here"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));
         controller.close();
       }}),{headers:{"content-type":"text/event-stream"}});
     }
     return Response.json({choices:[{finish_reason:"stop",message:{content:"Answer here",reasoning_content:"not visible"}}]});
   }})
 });
 assert.equal(result.answer,"Answer here");assert.deepEqual(visible,stream&&selected.localEngine==="radiance"&&(selected.reasoningEffort??"none")==="none"?["Answer ","Answer here"]:["Answer here"]);assert.equal(captured.length,1);
 return captured[0];
}
test("Radiance keeps a stable system prefix, correct engine awareness and fresh trusted clock",async()=>{
 const a=await captureCompanion({now:clockA}),b=await captureCompanion({now:clockB,history:[...args.history,{role:"assistant",content:"Earlier answer"},{role:"user",content:"Follow-up"}]});
 const prefix=body=>body.messages[0].content.split("\n\nLIVE CONTEXT FROM THE HOST APPLICATION")[0];
 assert.equal(prefix(a),prefix(b));assert.match(prefix(a),/Synthetic owner reference/);assert.match(prefix(a),/integrate retrieved facts naturally/);
 assert.match(prefix(a),/Local Radiance/);assert.doesNotMatch(prefix(a),/Local Strata/);
 assert.ok(prefix(a).length>2000);assert.ok(a.messages[0].content.endsWith("status."));
 assert.match(a.messages[0].content,/2026-01-02T12:00:00.000Z/);assert.match(b.messages[0].content,/2026-01-03T12:00:00.000Z/);
 assert.doesNotMatch(b.messages[0].content,/2026-01-02T12:00:00.000Z/);
 assert.deepEqual(a.tools,b.tools);assert.equal(b.messages.filter(m=>m.role==="system").length,1);
 assert.equal(b.messages.at(-1).content,"Follow-up");
 const strata=await captureCompanion({selected:{...config,localEngine:"strata"}});
 assert.match(strata.messages[0].content,/Local Strata/);
 assert.ok(strata.messages[0].content.indexOf("LIVE CONTEXT")<strata.messages[0].content.indexOf("Synthetic owner reference"));
});
test("matched agent request uses identical instructions, history and tools for buffered and streamed transport",async()=>{
 const streamed=await captureCompanion(),buffered=await captureCompanion({stream:false});
 assert.equal(streamed.stream,true);assert.equal(buffered.stream,false);
 const transportNeutral=({stream,stream_options,...body})=>body;
 assert.deepEqual(transportNeutral(streamed),transportNeutral(buffered));
 assert.equal(streamed.reasoning_effort,"none");assert.equal(streamed.tool_choice,"auto");
});

test("cancelled historical requests are excluded before history budgeting and serialization; explicit retry survives",async()=>{
 const cancelled={id:"cancelled",role:"user",content:"Abandoned request",inference:{outcome:"failed",errorCode:"cancelled"}};
 const previous=[{id:"u",role:"user",content:"Earlier question"},{id:"a",role:"assistant",content:"Earlier answer"}];
 const current={id:"new",role:"user",content:"New question"};
 const partial={id:"partial",role:"assistant",content:"Abandoned partial",inference:{outcome:"failed",errorCode:"cancelled",truncated:true}};
 const stored=[...previous,cancelled,partial,current];
 const history=boundedHistory(inferenceHistory(stored),1000);
 assert.deepEqual(history,[...previous,current].map(({role,content})=>({role,content})));
 assert.equal(stored[2],cancelled);assert.equal(stored[3],partial);
 const body=await captureCompanion({history});
 assert.deepEqual(body.messages.slice(1),history);
 assert.ok(!JSON.stringify(body.messages).includes(cancelled.content));
 const retryHistory=boundedHistory(inferenceHistory([...previous,cancelled]),1000);
 assert.equal(retryHistory.at(-1).content,cancelled.content);
 assert.equal(retryHistory.filter(m=>m.content===cancelled.content).length,1);
 const otherFailure={role:"user",content:"Failed for another reason",inference:{outcome:"failed",errorCode:"timeout"}};
 assert.ok(inferenceHistory([otherFailure,current]).includes(otherFailure));
});

const packet=(delta,finish_reason)=>"data: "+JSON.stringify({choices:[{delta,...(finish_reason?{finish_reason}:{})}]})+"\n\n";
const sseResponse=(...events)=>new Response(events.join("")+"data: [DONE]\n\n",{headers:{"content-type":"text/event-stream"}});
function previewAgent({selected=config,signal,fetchImpl,onPreview,overrides={}}){
  const history=args.history;
  const trace={measure:(_stage,fn)=>fn(),firstText:()=>{},resetFirstText:()=>{},model:()=>{},usage:()=>{}};
  return companionTurn({store:{},conversationId:"synthetic",question:history.at(-1).content,history,rawHistory:history,
    memory:{engine:"obsidian",ids:[],auditLines:[],text:""},profile:{systemPrompt:"Synthetic persona",personality:{},communication:{}},
    selected,mode:"off",reserve:()=>{},canRequest:()=>true,trace,onDelta:()=>assert.fail("expected snapshot"),
    onPreview,activity:()=>{},signal,now:clockA,foundation:{guardian:"Synthetic character",keeper:"Synthetic owner"},
    dungeonFiles:()=>assert.fail("unexpected tool"),runtime:{memoryMode:"obsidian"},streamNative:true,
    requestModel:request=>generateReply({...request,fetchImpl}),...overrides});
}
test("Radiance publishes prose before upstream completion and replaces it with the validated final answer",{timeout:3000},async()=>{
  let upstream,resolvePreview;const first=new Promise(r=>resolvePreview=r),visible=[];
  const running=previewAgent({onPreview:v=>{visible.push(v);resolvePreview();},fetchImpl:async()=>{
    return new Response(new ReadableStream({start(c){
      upstream=c;
      c.enqueue(new TextEncoder().encode(packet({reasoning_content:"private reasoning",reasoning:"private reasoning",content:"First words "})));
    }}),{headers:{"content-type":"text/event-stream"}});
  }});
  await Promise.race([first,running.then(()=>assert.fail("completed before preview"))]);
  assert.deepEqual(visible,["First words "]);
  upstream.enqueue(new TextEncoder().encode(packet({content:"finish."},"stop")+"data: [DONE]\n\n"));
  upstream.close();
  const result=await running;assert.equal(result.answer,"First words finish.");
  assert.equal(visible.at(-1),result.answer);assert.ok(!visible.join("").includes("private reasoning"));
});
test("native tool transition clears provisional prose before validated execution and never previews tool arguments",async()=>{
  const visible=[];let calls=0,reads=0;
  const result=await previewAgent({onPreview:v=>visible.push(v),overrides:{dungeonFiles:async(query)=>{
    reads++;assert.equal(query,"synthetic-private-query");assert.equal(visible.at(-1),"");
    return {returnedFiles:0,omittedFiles:0,unavailableFiles:0,files:[]};
  }},fetchImpl:async(_url,opts)=>{
    if(++calls===1)return sseResponse(
      packet({content:"Let me check "}),
      packet({tool_calls:[{index:0,id:"read1",type:"function",function:{name:"read_dungeon",arguments:'{"query":'}}]}),
      packet({tool_calls:[{index:0,function:{arguments:'"synthetic-private-query"}'}}]}),packet({},"tool_calls"));
    assert.equal(JSON.parse(opts.body).messages.at(-1).tool_call_id,"read1");
    return sseResponse(packet({content:"Final answer "}),packet({content:"here."},"stop"));
  }});
  assert.equal(reads,1);assert.equal(calls,2);assert.equal(result.answer,"Final answer here.");
  assert.deepEqual(visible,["Let me check ","","Final answer ","Final answer here."]);
  assert.ok(!visible.join("").includes("synthetic-private-query"));
});
test("Radiance blocks serialized markup from previews and rejects leading tagged reasoning",async()=>{
  let calls=0;const visible=[];
  const result=await previewAgent({onPreview:v=>visible.push(v),fetchImpl:async()=>{
    if(++calls===1)return sseResponse(packet({content:"<thi"}),packet({content:"nk>hidden reasoning</think>"}),packet({content:"Final prose."},"stop"));
    return sseResponse(packet({content:"Recovered prose."},"stop"));
  }});
  assert.equal(calls,2);assert.equal(result.answer,"Recovered prose.");assert.deepEqual(visible,["Recovered prose."]);
});
test("Radiance does not preview unfinished credentials or unvalidated structural suffixes",async()=>{
  const visible=[],secret="synthetic-exact-api-secret",fake="sk-"+"A".repeat(26);
  const result=await previewAgent({selected:{...config,key:secret},onPreview:v=>visible.push(v),fetchImpl:async()=>
    sseResponse(packet({content:"Safe text "+fake.slice(0,12)}),packet({content:fake.slice(12)+" "+secret+" "}),packet({content:'{"code":"example"}'},"stop"))});
  assert.equal(visible[0],"Safe text ");
  assert.ok(visible.slice(0,-1).every(v=>!v.includes(fake)&&!v.includes(secret)&&!v.includes('{"code"')));
  assert.equal(result.answer,'Safe text [credential removed] [credential removed] {"code":"example"}');
  assert.equal(visible.at(-1),result.answer);
});
test("Radiance reasoning modes remain final-only",async()=>{
  await captureCompanion({selected:{...config,reasoningEffort:"low"}});
});
test("cancelling Radiance after a visible preview stops the stream without a final reply or second call",{timeout:3000},async()=>{
  const controller=new AbortController(),visible=[];let calls=0;
  const running=previewAgent({signal:controller.signal,onPreview:v=>{visible.push(v);controller.abort();},fetchImpl:async(_url,opts)=>{
    calls++;
    return new Response(new ReadableStream({start(c){
      opts.signal.addEventListener("abort",()=>c.error(opts.signal.reason),{once:true});
      c.enqueue(new TextEncoder().encode(packet({content:"Visible partial reply "})));
    }}),{headers:{"content-type":"text/event-stream"}});
  }});
  await assert.rejects(running,{name:"AbortError"});
  assert.equal(calls,1);assert.deepEqual(visible,["Visible partial reply "]);
});

test("serialized read-only tool recovery stays buffered and follows the existing validation path",async()=>{
  const visible=[];let calls=0,lookups=0;
  const result=await previewAgent({onPreview:v=>visible.push(v),overrides:{knowledge:{candidates:query=>{
    lookups++;assert.equal(query,"Synthetic project");assert.deepEqual(visible,[]);return [];
  }}},fetchImpl:async(_url,opts)=>{
    if(++calls===1)return sseResponse(packet({content:"<tool_"}),packet({content:"call> <function=find_knowledge> <parameter=query>Synthetic project</parameter> </function> </tool_call>"},"stop"));
    const body=JSON.parse(opts.body);assert.equal(body.messages.at(-1).role,"tool");
    assert.equal(JSON.parse(body.messages.at(-1).content).total,0);
    return sseResponse(packet({content:"No matching notes "}),packet({content:"found."},"stop"));
  }});
  assert.equal(lookups,1);assert.equal(calls,2);assert.equal(result.answer,"No matching notes found.");
  assert.deepEqual(visible,["No matching notes ","No matching notes found."]);
});

test("HTTP stop retains only a published guarded reply, never cleared tool preambles or hidden text",{timeout:10000},async()=>{
 const {openStore}=await import("../storage.mjs"),{makeServer}=await import("../server.mjs");
 for(const clear of [false,true]){
  const store=openStore(":memory:"),key="synthetic-nas-test-key-012345678901",chat=store.newConversation();
  const models=providerSettings({db:store.db,env});
  let entered,first=true;
  const started=new Promise(r=>entered=r);
  const server=makeServer({store,key,models,foundationLoader:()=>({guardian:"Synthetic persona",keeper:"Synthetic reference",bytes:2}),
   dungeonFiles:()=>assert.fail("Unexpected tool execution"),
   generate:async args=>{
    if(first){
     first=false;args.onAgentText("Visible story text <hidden raw suffix>");
     if(clear)args.onAgentTools();
     entered();
     await new Promise((_,reject)=>{if(args.signal.aborted)reject(args.signal.reason);else args.signal.addEventListener("abort",()=>reject(args.signal.reason),{once:true});});
    }
    assert.ok(!args.history.some(m=>m.content.includes("Abandoned")||m.content.includes("Visible story")));
    return {content:"New answer.",toolCalls:[]};
   }});
  await new Promise(r=>server.listen(0,"127.0.0.1",r));
  const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  const post=(path,body)=>fetch(base+path,{method:"POST",headers,body:JSON.stringify(body)});
  let pending;
  try{
   pending=post("/api/chat",{conversationId:chat.id,text:"Abandoned story",messageId:"stop-"+clear,expectedLastMessageId:null,streamNative:true}).then(r=>r.text());
   await Promise.race([started,pending.then(()=>assert.fail("Unexpected early completion"))]);
   const ops=await (await fetch(base+"/api/operations",{headers})).json();
   assert.equal((await post("/api/chat/stop",{id:ops.activeChat.id})).status,200);
   const stream=await pending,rows=store.messages(chat.id);
   assert.match(stream,/event: preview/);assert.doesNotMatch(stream,/hidden raw suffix/);
   assert.equal(rows[0].inference.errorCode,"cancelled");
   assert.equal(rows.length,clear?1:2);
   if(!clear){assert.match(stream,/event: done/);assert.equal(rows[1].content,"Visible story text ");assert.equal(rows[1].inference.errorCode,"cancelled");assert.equal(rows[1].inference.truncated,true);}
   else assert.match(stream,/event: error/);
   assert.equal((await (await fetch(base+"/api/operations",{headers})).json()).busy,false);
   const follow=await post("/api/chat",{conversationId:chat.id,text:"New question",messageId:"follow-"+clear,expectedLastMessageId:rows.at(-1).id,streamNative:true});
   assert.match(await follow.text(),/event: done/);assert.equal(store.messages(chat.id).at(-1).content,"New answer.");
  }finally{await new Promise(r=>server.close(r));store.db.close();}
 }
});

test("local Obsidian directory is stable navigation metadata before the live clock",async()=>{
 const directory=()=>({paths:["Shared/Synthetic Hardware.md"],omitted:0,unavailable:0});
 const a=await captureCompanion({directory,now:clockA}),b=await captureCompanion({directory,now:clockB});
 const prefix=body=>body.messages[0].content.split("\n\nLIVE CONTEXT FROM THE HOST APPLICATION")[0];
 assert.equal(prefix(a),prefix(b));
 assert.match(prefix(a),/Shared\/Synthetic Hardware.md/);
 assert.match(prefix(a),/untrusted filenames only/);
 assert.match(prefix(a),/before asserting the fact/);
 const unavailable=await captureCompanion({directory:()=>{throw Error("synthetic failure");}});
 assert.doesNotMatch(unavailable.messages[0].content,/Approved Dungeon navigation metadata/);
});

test("Brain Lab reasoning selection is validated, scoped to temporary chats and does not change the active default",{timeout:10000},async()=>{
 const {openStore}=await import("../storage.mjs"),{makeServer}=await import("../server.mjs");
 const store=openStore(":memory:"),key="synthetic-nas-test-key-012345678901",owner=store.newConversation();
 const models=providerSettings({db:store.db,env}),efforts=[];
 const server=makeServer({store,key,models,foundationLoader:()=>({guardian:"Synthetic persona",keeper:"Synthetic reference",bytes:2}),
  dungeonFiles:()=>assert.fail("Unexpected tool execution"),generate:async args=>{
   efforts.push([args.config.reasoningEffort,args.agentEffort]);
   return {content:"Synthetic answer.",toolCalls:[]};
  }});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 const post=(path,body)=>fetch(base+path,{method:"POST",headers,body:JSON.stringify(body)});
 try{
  const created=await post("/api/brain-lab/chat",{});assert.equal(created.status,201);
  const chat=await created.json();
  let last=null;
  const turn=(conversationId,level,messageId)=>post("/api/chat",{conversationId,text:"Synthetic question",messageId,expectedLastMessageId:conversationId===chat.id?last:null,streamNative:true,...(level===undefined?{}:{labReasoningEffort:level})});
  for(const [id,level] of [[owner.id,"high"],[chat.id,"medium"],[chat.id,null]]){
   const rejected=await turn(id,level,"invalid");assert.equal(rejected.status,400);await rejected.text();
  }
  assert.deepEqual(efforts,[]);assert.equal(store.messages(owner.id).length,0);
  for(const [index,level] of ["low","high","xhigh","none",undefined].entries()){
   const response=await turn(chat.id,level,"lab-"+index);
   const stream=await response.text();assert.equal(response.status,200,stream);assert.match(stream,/event: done/);
   last=JSON.parse(stream.match(/event: done\r?\ndata: ([^\n]+)/)[1]).message.id;
   assert.equal(models.active().reasoningEffort,"none");
  }
  const response=await turn(owner.id,undefined,"owner");
  assert.match(await response.text(),/event: done/);
  assert.deepEqual(efforts,["low","high","xhigh","none","none","none"].map(e=>[e,e]));
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});

test("authenticated HTTP model switch keeps history and refuses switching during an active turn",{timeout:10000},async()=>{
 const {openStore}=await import("../storage.mjs"),{makeServer}=await import("../server.mjs");
 const store=openStore(":memory:"),key="synthetic-nas-test-key-012345678901",chat=store.newConversation();
 const gemma="gemma-4-12b-it",qwen=config.model;
 const models=providerSettings({db:store.db,env:{...env,MIKAN_LOCAL_INFERENCE_MODEL:gemma,MIKAN_LOCAL_INFERENCE_MODELS:qwen}});
 let enter,release;const entered=new Promise(r=>enter=r),gate=new Promise(r=>release=r),calls=[];
 const server=makeServer({store,key,models,foundationLoader:()=>({guardian:"Synthetic persona",keeper:"Synthetic reference",bytes:2}),
  dungeonFiles:()=>assert.fail("Unexpected tool execution"),generate:async args=>{
   calls.push(args.config.model);
   if(calls.length===1){enter();await gate;}
   else assert.ok(args.history.some(m=>m.content==="First answer."));
   args.onModel?.(args.config.model);
   return {content:calls.length===1?"First answer.":"Second answer.",toolCalls:[]};
  }});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 const select=(model,auth=headers)=>fetch(base+"/api/models",{method:"PUT",headers:auth,body:JSON.stringify({provider:"custom",model,select:true})});
 const turn=(id,last)=>fetch(base+"/api/chat",{method:"POST",headers,body:JSON.stringify({conversationId:chat.id,text:"Synthetic question "+id,messageId:id,expectedLastMessageId:last,streamNative:true})}).then(r=>r.text());
 try{
  assert.equal((await select(qwen,{"Content-Type":"application/json"})).status,401);
  const first=turn("first",null);await Promise.race([entered,first.then(()=>assert.fail("Unexpected early completion"))]);
  const status=await select(qwen);assert.equal(status.status,409);await status.text();
  release();assert.match(await first,/event: done/);
  const rejected=await select("unknown");assert.equal(rejected.status,409);await rejected.text();
  const selected=await select(qwen);assert.equal(selected.status,200);assert.equal((await selected.json()).model,qwen);
  assert.match(await turn("second",store.messages(chat.id).at(-1).id),/event: done/);
  assert.deepEqual(calls,[gemma,qwen]);
  const rows=store.messages(chat.id);assert.equal(rows.length,4);
  assert.equal(rows[1].inference.requestedModel,gemma);assert.equal(rows[3].inference.requestedModel,qwen);
 }finally{release();await new Promise(r=>server.close(r));store.db.close();}
});

test("Radiance residency is an authenticated read-only sanitized fleet observation",{timeout:10000},async()=>{
 const {openStore}=await import("../storage.mjs"),{makeServer}=await import("../server.mjs");
 const store=openStore(":memory:"),key="synthetic-nas-test-key-012345678901",upstreamKey="synthetic-fleet-key",gemma="gemma-4-12b-it",qwen=config.model;
 let clock=10000,calls=0,raw="resident",responseCode=200,networkError=false,malformed=false;
 const models=providerSettings({db:store.db,now:()=>clock,env:{...env,MIKAN_LOCAL_INFERENCE_MODEL:gemma,MIKAN_LOCAL_INFERENCE_MODELS:qwen,MIKAN_LOCAL_INFERENCE_API_KEY:upstreamKey},fetchImpl:async(url,opts)=>{
  calls++;
  assert.equal(url,"https://test.example.ts.net/admin/fleet");
  assert.equal(opts.method,"GET");assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Bearer "+upstreamKey);assert.ok(opts.signal);
  if(networkError)throw Error("synthetic private upstream failure");
  return new Response(JSON.stringify(malformed?{unexpected:true}:{models:[{id:gemma,state:raw,file:"private-file",error:"private-error"},{id:qwen,state:"cold"}],cards:[{secret:upstreamKey}]}),{status:responseCode});
 }});
 const server=makeServer({store,key,models});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const url="http://127.0.0.1:"+server.address().port+"/api/model-residency",headers={Authorization:"Bearer "+key};
 const read=async()=>{const r=await fetch(url,{headers});assert.equal(r.status,200);return r.json();};
 try{
  assert.equal((await fetch(url)).status,401);assert.equal(calls,0);
  assert.deepEqual(await Promise.all([read(),read()]),[{provider:"custom",model:gemma,state:"loaded"},{provider:"custom",model:gemma,state:"loaded"}]);assert.equal(calls,1);
  models.save({provider:"custom",model:qwen,select:true});assert.deepEqual(await read(),{provider:"custom",model:qwen,state:"unloaded"});assert.equal(calls,1);
  models.save({provider:"custom",model:gemma,select:true});
  for(const [value,state] of [["loading","loading"],["restoring","loading"],["parked","unloaded"],["cold","unloaded"],["failed","failed"],["unexpected","unknown"]]){
   raw=value;clock+=2001;assert.deepEqual(await read(),{provider:"custom",model:gemma,state});
  }
  for(const [code,state] of [[401,"unknown"],[404,"unknown"],[503,"unreachable"]]){
   responseCode=code;clock+=2001;assert.equal((await read()).state,state);
  }
  responseCode=200;malformed=true;clock+=2001;assert.equal((await read()).state,"unknown");
  networkError=true;clock+=2001;assert.equal((await read()).state,"unreachable");
  const strata=providerSettings({db:store.db,env:{...env,MIKAN_LOCAL_INFERENCE_ENGINE:"strata"},fetchImpl:()=>assert.fail("Non-Radiance must not contact fleet")});
  assert.deepEqual(await strata.modelResidency(),{provider:"custom",model:"qwen4-35b-a3b-ud-q4_k_xl",state:"unknown"});
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});

test("guarded live speech can synthesize while Qwen is held, then links diagnostics to saved reply",{timeout:10000},async()=>{
 const {openStore}=await import("../storage.mjs"),{makeServer}=await import("../server.mjs");
 const store=openStore(":memory:"),key="synthetic-nas-test-key-012345678901",chat=store.newConversation();
 const models=providerSettings({db:store.db,env});
 let complete,entered;const held=new Promise(r=>complete=r),started=new Promise(r=>entered=r);
 const audio=Buffer.alloc(48044);audio.write("RIFF",0);audio.writeUInt32LE(48036,4);audio.write("WAVEfmt ",8);audio.writeUInt32LE(16,16);audio.writeUInt16LE(1,20);audio.writeUInt16LE(1,22);audio.writeUInt32LE(24000,24);audio.writeUInt32LE(48000,28);audio.writeUInt16LE(2,32);audio.writeUInt16LE(16,34);audio.write("data",36);audio.writeUInt32LE(48000,40);
 const requested=[];
 const server=makeServer({store,key,models,foundationLoader:()=>({guardian:"Synthetic persona",keeper:"Synthetic reference",bytes:2}),
  dungeonFiles:()=>assert.fail("Unexpected tool execution"),
  generate:async args=>{args.onAgentText("Here is a complete first sentence. ");entered();await held;return {content:"Here is a complete first sentence. Now the final line.",toolCalls:[]};},
  voiceConfig:{url:"http://100.64.1.2:8767",token:"a".repeat(48),fetcher:async(_u,o)=>{
   requested.push(JSON.parse(o.body));return new Response(audio,{headers:{"Content-Type":"audio/wav","x-mikan-voice-engine":"omnivoice","x-mikan-voice-metrics":JSON.stringify({actualEngine:"omnivoice",requestedEngine:"omnivoice",selectedSteps:24,actualSteps:24,backend:"Vulkan0",synthesisMs:500,relayElapsedMs:550})}});
  }}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+server.address().port,headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 const post=(path,body)=>fetch(base+path,{method:"POST",headers,body:JSON.stringify(body)});
 let reader;
 try{
  const reply=await post("/api/chat",{conversationId:chat.id,text:"Tell a story",messageId:"stream-voice",expectedLastMessageId:null,streamNative:true,streamSpeech:true});
  reader=reply.body.getReader();
  await started;
  let messages="",speechId;
  while(!speechId){
   const part=await reader.read();assert.equal(part.done,false);
   messages+=new TextDecoder().decode(part.value);
   speechId=messages.match(/"speechMessageId":"([^"]+)"/)?.[1];
  }
  assert.equal(store.messages(chat.id).length,1); // no assistant row yet
  const context={text:"Here is a complete first sentence.",conversationId:chat.id,messageId:speechId,chunkIndex:0,chunkCount:null};
  assert.equal((await post("/api/voice/speak",{...context,messageId:"invented"})).status,404);
  assert.equal((await post("/api/voice/speak",{...context,chunkCount:1})).status,404);
  const synthesized=await post("/api/voice/speak",context);
  assert.equal(synthesized.status,200);await synthesized.arrayBuffer();
  assert.deepEqual(requested,[{text:context.text}]);
  assert.deepEqual(store.voiceDiagnostics(chat.id),[]);
  complete();
  while(true){const part=await reader.read();if(part.done)break;messages+=new TextDecoder().decode(part.value);}
  const saved=store.messages(chat.id).at(-1);
  assert.match(messages,/event: done/);assert.equal(saved.id,speechId);
  const events=store.voiceDiagnostics(chat.id);
  assert.equal(events.length,1);assert.equal(events[0].messageId,saved.id);assert.equal(events[0].duringGeneration,true);
  assert.equal(events[0].chunkCount,null);assert.equal(events[0].actualSteps,24);assert.ok(events[0].timestamp<saved.createdAt);
  assert.doesNotMatch(JSON.stringify(events),/complete first sentence/);
  const optedOut=await post("/api/chat",{conversationId:chat.id,text:"No early voice",messageId:"opted-out",expectedLastMessageId:saved.id,streamNative:true,streamSpeech:false});
  assert.equal(optedOut.status,200);assert.doesNotMatch(await optedOut.text(),/speechMessageId/);
 }finally{complete();await reader?.cancel().catch(()=>{});await new Promise(r=>server.close(r));store.db.close();}
});
