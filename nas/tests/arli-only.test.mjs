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
