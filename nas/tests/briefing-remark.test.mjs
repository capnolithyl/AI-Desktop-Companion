import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {briefingToken,freeProviders,contextFor,cleanRemark,createBriefing} from "../briefing-remark.mjs";
const ctx={period:"morning",tasks:"due",calendar:"unknown"};
test("fixed free policy and only enum input",()=>{
 assert.deepEqual(freeProviders("openrouter,groq,nvidia").map(x=>x.provider),["nvidia","groq","openrouter"]);
 assert.throws(()=>freeProviders("arli"));assert.equal(contextFor({...ctx,email:"private"}),null);
 assert.equal(contextFor({...ctx,tasks:"private"}),null);assert.deepEqual(contextFor(ctx),ctx);
 assert.equal(cleanRemark("unfinished"),null);assert.equal(cleanRemark("<think>private</think>"),null);
 assert.notEqual(briefingToken("x"),"x");
});
test("falls through once, keeps cache, persists admission, no private context",async()=>{
 const db=new DatabaseSync(":memory:");let clock=1000000, calls=[];
 const models={briefingConfig:(provider,model)=>({provider,model,key:"fake-key"}),available:()=>true,reserve(){},cooldown(){},recordUsage(){}};
 const fetchImpl=async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return new Response(JSON.stringify({choices:[{finish_reason:url.includes("nvidia")?"length":"stop",message:{content:"One tiny victory at a time, you've got this!"}}]}));};
 const b=createBriefing({db,models,enabled:freeProviders("nvidia,groq,openrouter"),fetchImpl,now:()=>clock});
 b.request(ctx);b.request(ctx);
 for(let i=0;i<50&&b.view().refreshing;i++)await new Promise(r=>setTimeout(r,2));
 assert.equal(calls.length,2);assert.equal(b.view().provider,"groq");assert.equal(calls[1].body.max_completion_tokens,512);assert.equal(calls[1].body.messages[1].content,JSON.stringify(ctx));
 b.close();const c=createBriefing({db,models,enabled:freeProviders("nvidia,groq,openrouter"),fetchImpl,now:()=>clock});
 c.request(ctx);assert.equal(c.view().refreshing,false);clock+=4*3600000;assert.equal(c.view().stale,true);c.close();db.close();
});
test("openrouter only by default; busy and disabled no outbound",()=>{
 const db=new DatabaseSync(":memory:");const b=createBriefing({db,models:{},enabled:freeProviders(""),canRun:()=>false});
 assert.equal(b.request(ctx).refreshing,false);assert.equal(b.view().remark,null);b.close();db.close();
});
