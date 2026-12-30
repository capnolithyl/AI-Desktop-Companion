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
async function captureCompanion({now=clockA,stream=true,selected=config,history=args.history}={}){
 const captured=[],visible=[];
 const trace={measure:(_stage,fn)=>fn(),firstText:()=>{},resetFirstText:()=>{},model:()=>{},usage:()=>{}};
 const result=await companionTurn({
   store:{},conversationId:"synthetic",question:history.at(-1).content,history,rawHistory:history,
   memory:{engine:"obsidian",ids:[],auditLines:[],text:""},profile:{systemPrompt:"Synthetic persona",personality:{},communication:{}},
   selected,mode:"off",reserve:()=>{},canRequest:()=>true,trace,onDelta:v=>visible.push(v),onPreview:v=>visible.push(v),activity:()=>{},
   now,foundation:{guardian:"Synthetic character instructions",keeper:"Synthetic owner reference"},
   dungeonFiles:async()=>assert.fail("no actual tools"),runtime:{memoryMode:"obsidian"},streamNative:stream,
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
 assert.equal(result.answer,"Answer here");assert.deepEqual(visible,["Answer here"]);assert.equal(captured.length,1);
 return captured[0];
}
test("Radiance keeps a stable system prefix, correct engine awareness and fresh trusted clock",async()=>{
 const a=await captureCompanion({now:clockA}),b=await captureCompanion({now:clockB,history:[...args.history,{role:"assistant",content:"Earlier answer"},{role:"user",content:"Follow-up"}]});
 const prefix=body=>body.messages[0].content.split("\n\nLIVE CONTEXT FROM THE HOST APPLICATION")[0];
 assert.equal(prefix(a),prefix(b));assert.match(prefix(a),/Synthetic owner reference/);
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
 const stored=[...previous,cancelled,current];
 const history=boundedHistory(inferenceHistory(stored),1000);
 assert.deepEqual(history,[...previous,current].map(({role,content})=>({role,content})));
 assert.equal(stored[2],cancelled);
 const body=await captureCompanion({history});
 assert.deepEqual(body.messages.slice(1),history);
 assert.ok(!JSON.stringify(body.messages).includes(cancelled.content));
 const retryHistory=boundedHistory(inferenceHistory([...previous,cancelled]),1000);
 assert.equal(retryHistory.at(-1).content,cancelled.content);
 assert.equal(retryHistory.filter(m=>m.content===cancelled.content).length,1);
 const otherFailure={role:"user",content:"Failed for another reason",inference:{outcome:"failed",errorCode:"timeout"}};
 assert.ok(inferenceHistory([otherFailure,current]).includes(otherFailure));
});
