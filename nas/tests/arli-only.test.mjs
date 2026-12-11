import test from "node:test";
import assert from "node:assert/strict";
import {openStore} from "../storage.mjs";
import {providerSettings} from "../provider-settings.mjs";

test("Arli-only lock uses saved Arli model and refuses a different active provider",()=>{
  const store=openStore(":memory:");
  try{
    const models=providerSettings({db:store.db,env:{MIKAN_PROVIDER:"nvidia",NVIDIA_API_KEY:"synthetic-nvidia-key",ARLIAI_API_KEY:"synthetic-arli-key",MIKAN_INFERENCE_PROVIDER_LOCK:"arli"}});
    assert.equal(models.view().provider,"arli");
    assert.equal(models.view().inferenceProviderLock,"arli");
    models.save({provider:"arli",model:"synthetic-deepseek",select:true});
    assert.equal(models.active().provider,"arli");
    assert.equal(models.active().model,"synthetic-deepseek");
    assert.throws(()=>models.save({provider:"nvidia",select:true}),/locked to Arli/);
    assert.equal(models.active().provider,"arli");
    const missing=providerSettings({db:store.db,env:{MIKAN_PROVIDER:"nvidia",NVIDIA_API_KEY:"synthetic-nvidia-key",MIKAN_INFERENCE_PROVIDER_LOCK:"arli"}});
    assert.throws(()=>missing.active(),/Configure/);
  }finally{store.db.close();}
});

import {approvedPrivateProvider} from "../foundation.mjs";
import {generateReply} from "../providers.mjs";
test("host-pinned Strata mode preserves the privacy lock and rejects mutable destinations",async()=>{
 const store=openStore(":memory:");
 try{
  const env={MIKAN_PROVIDER:"nvidia",NVIDIA_API_KEY:"synthetic-nvidia-key",MIKAN_INFERENCE_PROVIDER_LOCK:"custom",MIKAN_LOCAL_INFERENCE_BASE_URL:"https://mikan.example.ts.net/v1"};
  assert.throws(()=>providerSettings({db:store.db,env:{...env,MIKAN_LOCAL_INFERENCE_BASE_URL:"https://public.example.com/v1"}}),/Tailscale/);
  assert.throws(()=>providerSettings({db:store.db,env:{...env,MIKAN_LOCAL_INFERENCE_BASE_URL:"http://mikan.example.ts.net/v1"}}),/HTTPS/);
  const models=providerSettings({db:store.db,env});
  const cfg=models.active();
  assert.equal(cfg.provider,"custom");assert.equal(cfg.model,"qwen4-35b-a3b-ud-q4_k_xl");assert.equal(cfg.key,"");
  assert.equal(models.view().model,cfg.model);
  assert.equal(models.view().inferenceProviderLock,"custom");
  assert.equal(approvedPrivateProvider(cfg),true);assert.equal(approvedPrivateProvider({provider:"custom"}),false);
  assert.throws(()=>models.save({provider:"custom",baseUrl:"https://public.example.com/v1"}),/pinned/);
  assert.throws(()=>models.save({provider:"custom",model:"another-model"}),/pinned/);
  assert.throws(()=>models.save({provider:"nvidia",select:true}),/locked to local/);
  await assert.rejects(models.refreshCustomModels(),/pinned/);
  assert.equal(models.save({provider:"custom",historyChars:16000}).historyChars,16000);
  for(let i=0;i<50;i++)models.reserve("custom");
  assert.equal(models.quota("custom").minuteLimit,null);
  const answer=await generateReply({config:cfg,system:"Synthetic system",history:[{role:"user",content:"Synthetic test"}],fetchImpl:async(url,opts)=>{
    assert.equal(url,"https://mikan.example.ts.net/v1/chat/completions");
    assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,undefined);
    return Response.json({model:cfg.model,choices:[{message:{content:"Synthetic reply"},finish_reason:"stop"}]});
  }});
  assert.equal(answer,"Synthetic reply");
 }finally{store.db.close();}
});
