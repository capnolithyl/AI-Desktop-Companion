import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {generateReply,failureDiagnostic} from "../providers.mjs";
import {providerSettings} from "../provider-settings.mjs";
import {openStore} from "../storage.mjs";

const config={provider:"arli",model:"Fastest",key:"synthetic-test-key"};
const args={config,system:"Test",history:[{role:"user",content:"Test"}],progressTimeouts:{firstOutputMs:100,idleMs:200}};
const event=delta=>"data: "+JSON.stringify({choices:[{delta}]})+"\n\n";
const finish="data: "+JSON.stringify({choices:[{delta:{},finish_reason:"stop"}]})+"\n\ndata: [DONE]\n\n";
const streamFetch=produce=>async(_url,{signal})=>{
  const encoder=new TextEncoder();
  const body=new ReadableStream({
    start(controller){
      const timers=[];
      const stop=()=>{for(const timer of timers)clearTimeout(timer);};
      const abort=()=>{stop();controller.error(signal.reason);};
      signal.addEventListener("abort",abort,{once:true});
      const emit=text=>controller.enqueue(encoder.encode(text));
      const later=(ms,fn)=>timers.push(setTimeout(fn,ms));
      const done=()=>{stop();signal.removeEventListener("abort",abort);controller.close();};
      produce({emit,later,done});
    }
  });
  return new Response(body,{headers:{"content-type":"text/event-stream"}});
};

test("first-output deadline covers stalled headers and ignores heartbeat-only events",async()=>{
  await assert.rejects(generateReply({...args,fetchImpl:async(_url,{signal})=>new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}))}),{code:"first-output-timeout"});
  await assert.rejects(generateReply({...args,fetchImpl:streamFetch(({emit})=>emit(": heartbeat\n\n"+event({role:"assistant"})))}),{code:"first-output-timeout"});
});

test("active stream can outlive initial deadline and each output resets idle deadline",async()=>{
  const reply=await generateReply({...args,fetchImpl:streamFetch(({emit,later,done})=>{
    emit(event({content:"one"}));
    later(110,()=>emit(event({content:" two"})));
    later(220,()=>{emit(event({content:" three"})+finish);done();});
  })});
  assert.equal(reply,"one two three");
});

test("output stall receives distinct diagnostic; manual cancellation releases Arli slot",async()=>{
  await assert.rejects(generateReply({...args,fetchImpl:streamFetch(({emit})=>emit(event({content:"partial"})))}),{code:"stream-idle-timeout"});
  assert.equal(failureDiagnostic({code:"stream-idle-timeout"}).kind,"timeout");
  const stop=new AbortController();
  const work=generateReply({...args,signal:stop.signal,fetchImpl:streamFetch(({emit})=>emit(event({content:"partial"})))});
  stop.abort();
  await assert.rejects(work,{name:"AbortError"});
  assert.equal(await generateReply({...args,fetchImpl:streamFetch(({emit,done})=>{emit(event({content:"ok"})+finish);done();})}),"ok");
});

test("Arli progress timeout settings default, persist, and reject invalid values",()=>{
  const dir=mkdtempSync(join(tmpdir(),"arli-timeouts-")),store=openStore(":memory:");
  try{
    const options={initial:config,db:store.db,file:join(dir,"providers.json")};
    const settings=providerSettings(options);
    assert.equal(settings.view().arliFirstOutputSeconds,90);
    assert.equal(settings.active().arliStreamIdleSeconds,60);
    settings.save({provider:"arli",arliFirstOutputSeconds:45,arliStreamIdleSeconds:120});
    const loaded=providerSettings(options);
    assert.equal(loaded.active().arliFirstOutputSeconds,45);
    assert.equal(loaded.active().arliStreamIdleSeconds,120);
    assert.throws(()=>loaded.save({provider:"arli",arliFirstOutputSeconds:0}));
    assert.throws(()=>loaded.save({provider:"arli",arliStreamIdleSeconds:"60"}));
  }finally{store.db.close();rmSync(dir,{recursive:true,force:true});}
});
