import {readFileSync,writeFileSync,renameSync,unlinkSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {customBaseUrl} from "./custom-provider.mjs";
import {NVIDIA_MODELS} from "../src/model-switcher.ts";
export const PROVIDERS=["nvidia","openrouter","gemini","groq","cerebras","arli","custom"];
export const DEFAULT_MODELS={nvidia:NVIDIA_MODELS[0],openrouter:"openrouter/free",gemini:"gemini-2.5-flash",groq:"openai/gpt-oss-120b",cerebras:"gpt-oss-120b",arli:"Qwen3.8-27B",custom:""};
const KEY_NAMES={nvidia:"NVIDIA_API_KEY",openrouter:"OPENROUTER_API_KEY",gemini:"GEMINI_API_KEY",groq:"GROQ_API_KEY",cerebras:"CEREBRAS_API_KEY",arli:"ARLIAI_API_KEY"};
const invalid=(message,status=400)=>Object.assign(new Error(message),{status});
const ARLI_COMPLETION_OPTIONS=[4096,8192,16384,32768],ARLI_TIMEOUT_OPTIONS=[120,180,300,600],ARLI_PROGRESS_TIMEOUT_OPTIONS=[15,30,45,60,90,120,180,300,600];
const GROQ_MODELS=["openai/gpt-oss-120b","openai/gpt-oss-20b"];
const modelValid=(provider,model)=>typeof model==="string"&&model.length<=120&&/^[\w./:-]{2,120}$/.test(model)&&
  (provider!=="openrouter"||model==="openrouter/free"||model.endsWith(":free"))&&
  (provider!=="gemini"||model.startsWith("gemini-"))&&(provider!=="groq"||GROQ_MODELS.includes(model))&&(provider!=="cerebras"||model==="gpt-oss-120b");
const effortOptions=(provider,model)=>["groq","cerebras"].includes(provider)?["low","medium","high"]:provider==="nvidia"&&model==="nvidia/nemotron-3-ultra-550b-a55b"?["auto","none","medium","high"]:[];
const radianceEfforts=["none","low","high","xhigh"];
const keyValid=key=>typeof key==="string"&&key.length>=12&&key.length<=512&&!/\s/.test(key);
export function providerSettings({initial,env={},file="",db,now=Date.now,fetchImpl=fetch}){
  const inferenceProviderLock=env.MIKAN_INFERENCE_PROVIDER_LOCK||null;
  if(inferenceProviderLock!==null&&!["arli","custom"].includes(inferenceProviderLock))throw Error("Unsupported MIKAN_INFERENCE_PROVIDER_LOCK");
  // A private custom lock is host-configured, never a browser-selected cloud endpoint.
  // The operator must restrict Tailscale Serve to Beholder and verify its target.
  const localInference=inferenceProviderLock==="custom";
  const localEngine=localInference?(env.MIKAN_LOCAL_INFERENCE_ENGINE||"strata"):null;
  if(localInference&&!["strata","radiance"].includes(localEngine))throw Error("Unsupported host local inference engine");
  const radiance=localEngine==="radiance";
  const localLabel=radiance?"Radiance":"Strata";
  let localBase="",localModel="",localKey="",localContextWindow=32768,localModels=[];
  if(localInference){
    localBase=customBaseUrl(env.MIKAN_LOCAL_INFERENCE_BASE_URL);
    const u=new URL(localBase);
    if(!u.hostname.endsWith(".ts.net")||u.pathname!=="/v1")throw Error("Local inference requires a trusted Tailscale HTTPS /v1 endpoint");
    localModel=env.MIKAN_LOCAL_INFERENCE_MODEL||(radiance?"qwen4-35b-a3b-iq4r":"qwen4-35b-a3b-ud-q4_k_xl");
    localKey=env.MIKAN_LOCAL_INFERENCE_API_KEY||"";
    localContextWindow=Number(env.MIKAN_LOCAL_INFERENCE_CONTEXT_TOKENS||32768);
    if(!Number.isSafeInteger(localContextWindow)||localContextWindow<8192||localContextWindow>262144)throw Error("Invalid host local inference context window");
    if(!modelValid("custom",localModel)||localKey&&(!keyValid(localKey)||localBase.includes(localKey)||localModel.includes(localKey)))throw Error("Invalid host local inference configuration");
    // The host owns the model allowlist, not the browser or upstream discovery.
    const additional=radiance&&env.MIKAN_LOCAL_INFERENCE_MODELS?env.MIKAN_LOCAL_INFERENCE_MODELS.split(",").map(m=>m.trim()):[];
    localModels=[...new Set([localModel,...additional])];
    if(localModels.length>32||localModels.some(m=>!modelValid("custom",m)||localKey&&m.includes(localKey)))throw Error("Invalid host local inference model allowlist");
  }
  const initialProvider=initial?.provider??env.MIKAN_PROVIDER??"nvidia";
  if(!PROVIDERS.includes(initialProvider))throw Error("Unsupported MIKAN_PROVIDER");
  const defaults={...DEFAULT_MODELS,[initialProvider]:initial?.model??env.MIKAN_MODEL??DEFAULT_MODELS[initialProvider]};
  const inherited=Object.fromEntries(PROVIDERS.map(p=>[p,p==="custom"?"":initial?.provider===p?initial.key:env[KEY_NAMES[p]]||""]));
  let saved={provider:initialProvider,models:defaults,keys:{},efforts:{groq:"medium",cerebras:"medium",nvidia:"auto"},cerebrasTier:"trial",historyChars:32000,autoCompaction:false,compactionThresholdChars:24000,compactionTargetTokens:2000,nativeStreaming:true,arliCompletionTokens:16384,arliTimeoutSeconds:300,arliFirstOutputSeconds:90,arliStreamIdleSeconds:60,customBaseUrl:"",customNativeTools:true,customCatalog:[],radianceEffort:"none"};
  if(file){
    try{
      const disk=JSON.parse(readFileSync(file,"utf8"));
      if(!PROVIDERS.includes(disk.provider))throw Error("Invalid saved provider");
      for(const p of PROVIDERS){
        if(modelValid(p,disk.models?.[p]))saved.models[p]=disk.models[p];
        if(keyValid(disk.keys?.[p]))saved.keys[p]=disk.keys[p];
        if(effortOptions(p,DEFAULT_MODELS[p]).includes(disk.efforts?.[p]))saved.efforts[p]=disk.efforts[p];
      }
      saved.provider=disk.provider;
      if(radianceEfforts.includes(disk.radianceEffort))saved.radianceEffort=disk.radianceEffort;
      if(radiance&&localModels.length>1&&localModels.includes(disk.radianceModel))saved.radianceModel=disk.radianceModel;
      if(disk.customBaseUrl){try{saved.customBaseUrl=customBaseUrl(disk.customBaseUrl);}catch{/* Invalid custom config must not disable other providers. */}}
      if(!saved.customBaseUrl)delete saved.keys.custom;
      if(typeof disk.customNativeTools==="boolean")saved.customNativeTools=disk.customNativeTools;
      if(saved.customBaseUrl&&saved.keys.custom&&Array.isArray(disk.customCatalog))saved.customCatalog=[...new Set(disk.customCatalog.filter(m=>modelValid("custom",m)&&!m.includes(saved.keys.custom)))].slice(0,1000);
      if(["trial","paid"].includes(disk.cerebrasTier))saved.cerebrasTier=disk.cerebrasTier;
      if([16000,32000,64000].includes(disk.historyChars))saved.historyChars=disk.historyChars;
      if(typeof disk.autoCompaction==="boolean")saved.autoCompaction=disk.autoCompaction;
      if([16000,24000,32000,48000].includes(disk.compactionThresholdChars))saved.compactionThresholdChars=disk.compactionThresholdChars;
      if([1000,1500,2000,2500,3000].includes(disk.compactionTargetTokens))saved.compactionTargetTokens=disk.compactionTargetTokens;
      if(typeof disk.nativeStreaming==="boolean")saved.nativeStreaming=disk.nativeStreaming;
      if(ARLI_COMPLETION_OPTIONS.includes(disk.arliCompletionTokens))saved.arliCompletionTokens=disk.arliCompletionTokens;
      if(ARLI_TIMEOUT_OPTIONS.includes(disk.arliTimeoutSeconds))saved.arliTimeoutSeconds=disk.arliTimeoutSeconds;
      if(ARLI_PROGRESS_TIMEOUT_OPTIONS.includes(disk.arliFirstOutputSeconds))saved.arliFirstOutputSeconds=disk.arliFirstOutputSeconds;
      if(ARLI_PROGRESS_TIMEOUT_OPTIONS.includes(disk.arliStreamIdleSeconds))saved.arliStreamIdleSeconds=disk.arliStreamIdleSeconds;
    }catch(e){if(e.code!=="ENOENT")throw Error("Could not read NAS provider settings");}
  }
  const credential=(p,s=saved)=>localInference&&p==="custom"?localKey:s.keys[p]||inherited[p]||"";
  const configured=(p,s=saved)=>localInference&&p==="custom"?true:keyValid(credential(p,s))&&(p!=="custom"||!!s.customBaseUrl);
  db.exec("CREATE TABLE IF NOT EXISTS nas_arli_catalog(id INTEGER PRIMARY KEY CHECK(id=1),credential_fingerprint TEXT NOT NULL,models_json TEXT NOT NULL)");
  const fingerprint=key=>createHash("sha256").update(key).digest("hex");
  const validArliCatalog=(values,key)=>[...new Set(values.filter(m=>modelValid("arli",m)&&!m.includes(key)))].sort().slice(0,1000);
  let arliCatalog=[];
  const cached=db.prepare("SELECT credential_fingerprint,models_json FROM nas_arli_catalog WHERE id=1").get();
  if(cached&&configured("arli")&&cached.credential_fingerprint===fingerprint(credential("arli"))){
    try{const values=JSON.parse(cached.models_json);if(Array.isArray(values))arliCatalog=validArliCatalog(values,credential("arli"));}catch{/* Refresh manually if cache is corrupt. */}
  }else if(cached)db.exec("DELETE FROM nas_arli_catalog");
  const modelFor=p=>localInference&&p==="custom"?(radiance&&localModels.includes(saved.radianceModel)?saved.radianceModel:localModel):saved.models[p];
  const models=p=>localInference&&p==="custom"?[...localModels]:p==="custom"?[...new Set([saved.models.custom,...saved.customCatalog].filter(Boolean))]:p==="arli"?[...new Set([saved.models.arli,...arliCatalog])]:p==="nvidia"?[...new Set([...NVIDIA_MODELS,defaults.nvidia,saved.models.nvidia])]:p==="groq"?GROQ_MODELS:p==="cerebras"?["gpt-oss-120b"]:[saved.models[p]];
  async function refreshArliModels(){
    if(!configured("arli"))throw invalid("Save your Arli API key first",400);
    const key=credential("arli");
    let result;
    try{
      const response=await fetchImpl("https://api.arliai.com/v1/models",{headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw invalid("Arli model discovery failed (HTTP "+response.status+")",502);
      result=await response.json();
    }catch(e){if(e?.status)throw e;throw invalid("Could not retrieve Arli models",502);}
    if(!Array.isArray(result?.data))throw invalid("Unexpected Arli model list",502);
    if(credential("arli")!==key)throw invalid("Arli key changed during discovery; refresh again",409);
    const nextCatalog=validArliCatalog(result.data.map(x=>x?.id),key);
    if(!nextCatalog.length)throw invalid("No accessible Arli models returned",502);
    db.prepare("INSERT INTO nas_arli_catalog VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET credential_fingerprint=excluded.credential_fingerprint,models_json=excluded.models_json").run(fingerprint(key),JSON.stringify(nextCatalog));
    arliCatalog=nextCatalog;
    return view();
  }
  function persist(next){
    if(file){
      const tmp=file+"."+randomUUID();
      try{writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flag:"wx"});renameSync(tmp,file);}
      catch{try{unlinkSync(tmp);}catch{}throw invalid("Could not save NAS provider settings",500);}
    }
  }
  async function refreshCustomModels(){
    if(localInference)throw invalid("Local inference endpoint and model are pinned by the NAS host",409);
    if(!configured("custom"))throw invalid("Save the custom API base URL and key first");
    const key=credential("custom"),base=saved.customBaseUrl;
    let result;
    try{
      const response=await fetchImpl(customBaseUrl(base)+"/models",{headers:{Authorization:"Bearer "+key,Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw invalid("Custom model discovery failed (HTTP "+response.status+"). Enter an exact model ID if discovery is unavailable.",502);
      result=await response.json();
    }catch(e){if(e?.status)throw e;throw invalid("Could not retrieve custom models. You can enter an exact model ID.",502);}
    if(!Array.isArray(result?.data))throw invalid("Unexpected custom model list; enter an exact model ID",502);
    if(credential("custom")!==key||saved.customBaseUrl!==base)throw invalid("Custom connection changed during discovery; refresh again",409);
    const catalog=[...new Set(result.data.map(x=>x?.id).filter(m=>modelValid("custom",m)&&!m.includes(key)))].sort().slice(0,1000);
    if(!catalog.length)throw invalid("No accessible models returned; enter an exact model ID",502);
    const next={...saved,customCatalog:catalog};persist(next);saved=next;
    return view();
  }
  const effectiveProvider=()=>inferenceProviderLock??saved.provider;
  function view(){
    const provider=effectiveProvider();
    return {inferenceProviderLock,...(localInference?{localEngine}:{}),provider,model:modelFor(provider),historyChars:saved.historyChars,autoCompaction:saved.autoCompaction,compactionThresholdChars:saved.compactionThresholdChars,compactionTargetTokens:saved.compactionTargetTokens,nativeStreaming:saved.nativeStreaming,arliCompletionTokens:saved.arliCompletionTokens,arliTimeoutSeconds:saved.arliTimeoutSeconds,arliFirstOutputSeconds:saved.arliFirstOutputSeconds,arliStreamIdleSeconds:saved.arliStreamIdleSeconds,cerebrasTier:saved.cerebrasTier,reasoningEffort:radiance?saved.radianceEffort:effortOptions(provider,saved.models[provider]).includes(saved.efforts[provider])?saved.efforts[provider]:null,reasoningOptions:radiance?radianceEfforts:effortOptions(provider,saved.models[provider]),
      providers:PROVIDERS.map(provider=>({provider,model:modelFor(provider),models:models(provider),configured:configured(provider),credentialSource:localInference&&provider==="custom"?"environment":saved.keys[provider]?"nas":configured(provider)?"environment":"missing",imageInput:"unsupported",nativeTools:"unverified",...(provider==="custom"?{baseUrl:localInference?localBase:saved.customBaseUrl,customNativeTools:localInference?true:saved.customNativeTools}:{})}))};
  }
  function active(){const p=effectiveProvider();return configFor(p,modelFor(p));}
  function configFor(p,model){
    if(!PROVIDERS.includes(p)||!models(p).includes(model))throw invalid("Select an approved configured model");
    if(!configured(p))throw invalid("Configure the selected provider API key in Models & providers.",503);
    if(!modelValid(p,model))throw invalid("Select an approved cloud model.",400);
    return {provider:p,model,key:credential(p),historyChars:saved.historyChars,autoCompaction:saved.autoCompaction,compactionThresholdChars:saved.compactionThresholdChars,compactionTargetTokens:saved.compactionTargetTokens,nativeStreaming:saved.nativeStreaming,...(p==="arli"?{arliCompletionTokens:saved.arliCompletionTokens,arliTimeoutSeconds:saved.arliTimeoutSeconds,arliFirstOutputSeconds:saved.arliFirstOutputSeconds,arliStreamIdleSeconds:saved.arliStreamIdleSeconds}:{}),...(p==="custom"?{baseUrl:localInference?localBase:saved.customBaseUrl,customNativeTools:localInference?true:saved.customNativeTools,...(localInference?{localInference:true,localEngine,contextWindow:localContextWindow,...(radiance?{reasoningEffort:saved.radianceEffort}:{})}:{})}:{}),...(effortOptions(p,model).includes(saved.efforts[p])?{reasoningEffort:saved.efforts[p]}:{})};
  }
  // Read-only fleet observation. Share short-lived, sanitized snapshots across clients.
  // Never load a model, expose upstream errors, or query a browser-configured URL.
  const residencyStates={resident:"loaded",loading:"loading",restoring:"loading",cold:"unloaded",parked:"unloaded",failed:"failed"};
  let fleetSnapshot=null,fleetPending=null;
  async function readFleet(){
    let response;
    try{
      response=await fetchImpl(new URL("/admin/fleet",localBase).href,{method:"GET",headers:{Accept:"application/json",...(localKey?{Authorization:"Bearer "+localKey}:{})},redirect:"error",signal:AbortSignal.timeout(2500)});
    }catch{return {states:new Map(),fallback:"unreachable"};}
    if(!response.ok){await response.body?.cancel().catch(()=>{});return {states:new Map(),fallback:[502,503,504].includes(response.status)?"unreachable":"unknown"};}
    try{
      const result=await response.json();
      if(!Array.isArray(result?.models))return {states:new Map(),fallback:"unknown"};
      return {states:new Map(result.models.filter(m=>localModels.includes(m?.id)).map(m=>[m.id,Object.hasOwn(residencyStates,m.state)?residencyStates[m.state]:"unknown"])),fallback:"unknown"};
    }catch{return {states:new Map(),fallback:"unknown"};}
  }
  async function modelResidency(){
    const provider=effectiveProvider(),model=modelFor(provider);
    if(!radiance)return {provider,model,state:"unknown"};
    if(!fleetSnapshot||now()-fleetSnapshot.at>=2000){
      if(!fleetPending)fleetPending=readFleet().then(snapshot=>fleetSnapshot={...snapshot,at:now()}).finally(()=>{fleetPending=null;});
      await fleetPending;
    }
    return {provider,model,state:fleetSnapshot.states.get(model)??fleetSnapshot.fallback};
  }
  // Fixed, independent briefing-only model IDs; never select or change chat.
  function briefingConfig(p,model){
    const approved={nvidia:"nvidia/nemotron-3-ultra-550b-a55b",groq:"openai/gpt-oss-20b",openrouter:"openrouter/free"};
    if(!Object.hasOwn(approved,p)||approved[p]!==model||!configured(p))throw invalid("Briefing provider unavailable",503);
    return {provider:p,model,key:credential(p)};
  }
  function save(patch){
    const p=patch?.provider;
    if(!PROVIDERS.includes(p))throw invalid("Unknown cloud provider");
    const hostLocal=localInference&&p==="custom";
    if(hostLocal&&["baseUrl","customNativeTools","apiKey","clearKey"].some(field=>patch[field]!==undefined))throw invalid("Local inference endpoint and key are pinned by the NAS host",409);
    if(hostLocal&&(patch.model!==undefined||patch.select!==undefined)&&(!radiance||localModels.length<2||!localModels.includes(patch.model)||patch.select!==true))throw invalid("Local inference model is pinned to the NAS host allowlist",409);
    const next={...saved,models:{...saved.models},keys:{...saved.keys},efforts:{...saved.efforts}};
    if(patch.baseUrl!==undefined||patch.customNativeTools!==undefined){
      if(p!=="custom")throw invalid("Custom connection settings require the custom provider");
      if(patch.baseUrl!==undefined){
        const base=customBaseUrl(patch.baseUrl);
        if(base!==saved.customBaseUrl){
          if(saved.keys.custom&&patch.apiKey===undefined&&patch.clearKey!==true)throw invalid("Enter a new API key (or remove the old key first) when changing the API base URL");
          next.customBaseUrl=base;next.customCatalog=[];
          if(patch.model===undefined)next.models.custom="";
        }
      }
      if(patch.customNativeTools!==undefined){
        if(typeof patch.customNativeTools!=="boolean")throw invalid("Invalid native tools setting");
        next.customNativeTools=patch.customNativeTools;
      }
    }
    if(patch.model!==undefined){
      if(!modelValid(p,patch.model))throw invalid("Invalid model; OpenRouter must use a free route");
      if(hostLocal)next.radianceModel=patch.model;else next.models[p]=patch.model;
    }
    if(patch.reasoningEffort!==undefined){
      if(radiance&&p==="custom"){
        if(!radianceEfforts.includes(patch.reasoningEffort))throw invalid("Unsupported Radiance reasoning effort");
        next.radianceEffort=patch.reasoningEffort;
      }else{
        if(!effortOptions(p,next.models[p]).includes(patch.reasoningEffort))throw invalid("Unsupported reasoning effort for this model");
        next.efforts[p]=patch.reasoningEffort;
      }
    }
    if(patch.cerebrasTier!==undefined){
      if(p!=="cerebras"||!["trial","paid"].includes(patch.cerebrasTier))throw invalid("Invalid Cerebras quota tier");
      next.cerebrasTier=patch.cerebrasTier;
    }
    if(patch.apiKey!==undefined){
      if(!keyValid(patch.apiKey))throw invalid("API key must be 12–512 non-whitespace characters");
      next.keys[p]=patch.apiKey;
    }
    if(patch.clearKey===true)delete next.keys[p];
    if(p==="custom"&&next.keys.custom!==saved.keys.custom)next.customCatalog=[];
    if(p==="custom"&&next.keys.custom&&!next.customBaseUrl)throw invalid("Save a trusted HTTPS API base URL with your API key");
    if(p==="custom"&&next.keys.custom&&(next.customBaseUrl.includes(next.keys.custom)||next.models.custom.includes(next.keys.custom)))throw invalid("Do not put the API key in the base URL or model ID");
    if(patch.nativeStreaming!==undefined){if(typeof patch.nativeStreaming!=="boolean")throw invalid("Invalid streaming setting");next.nativeStreaming=patch.nativeStreaming;}
    if(patch.arliCompletionTokens!==undefined){
      if(p!=="arli"||!ARLI_COMPLETION_OPTIONS.includes(patch.arliCompletionTokens))throw invalid("Invalid Arli completion budget");
      next.arliCompletionTokens=patch.arliCompletionTokens;
    }
    if(patch.arliTimeoutSeconds!==undefined){
      if(p!=="arli"||!ARLI_TIMEOUT_OPTIONS.includes(patch.arliTimeoutSeconds))throw invalid("Invalid Arli request timeout");
      next.arliTimeoutSeconds=patch.arliTimeoutSeconds;
    }
    for(const field of ["arliFirstOutputSeconds","arliStreamIdleSeconds"]){
      if(patch[field]===undefined)continue;
      if(p!=="arli"||!ARLI_PROGRESS_TIMEOUT_OPTIONS.includes(patch[field]))throw invalid("Invalid Arli progress timeout");
      next[field]=patch[field];
    }
    if(patch.historyChars!==undefined){
      if(![16000,32000,64000].includes(patch.historyChars))throw invalid("Invalid history budget");
      next.historyChars=patch.historyChars;
    }
    if(patch.autoCompaction!==undefined){
      if(!hostLocal||typeof patch.autoCompaction!=="boolean")throw invalid("Auto-compaction requires host-pinned local inference");
      next.autoCompaction=patch.autoCompaction;
    }
    if(patch.compactionThresholdChars!==undefined){
      if(!hostLocal||![16000,24000,32000,48000].includes(patch.compactionThresholdChars))throw invalid("Invalid compaction threshold");
      next.compactionThresholdChars=patch.compactionThresholdChars;
    }
    if(patch.compactionTargetTokens!==undefined){
      if(!hostLocal||![1000,1500,2000,2500,3000].includes(patch.compactionTargetTokens))throw invalid("Invalid checkpoint target");
      next.compactionTargetTokens=patch.compactionTargetTokens;
    }
    if(patch.select===true){
      if(inferenceProviderLock&&p!==inferenceProviderLock)throw invalid("NAS inference is locked to "+(localInference?"local "+localLabel:"Arli"),409);
      if(!configured(p,next))throw invalid("Configure a key before selecting this provider");
      if(!hostLocal){
        if(!modelValid(p,next.models[p]))throw invalid("Select an approved cloud model");
        next.provider=p;
      }
    }
    persist(next);
    if(credential("arli",next)!==credential("arli",saved)){arliCatalog=[];db.exec("DELETE FROM nas_arli_catalog");}
    saved=next;return view();
  }
  // Count actual outbound attempts (not chat turns); retain counts across restarts.
  db.exec("CREATE TABLE IF NOT EXISTS nas_provider_requests (provider TEXT NOT NULL,started_at INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS nas_provider_request_time ON nas_provider_requests(provider,started_at); CREATE TABLE IF NOT EXISTS nas_provider_cooldown(provider TEXT PRIMARY KEY,until_ms INTEGER NOT NULL)");
  // Separate metering from request admission. Record only numeric metadata, never
  // prompts, credentials or generated text. Missing provider usage stays unknown.
  db.exec("CREATE TABLE IF NOT EXISTS nas_token_usage(id INTEGER PRIMARY KEY,provider TEXT NOT NULL,model TEXT NOT NULL,source TEXT NOT NULL,started_at INTEGER NOT NULL,finished_at INTEGER NOT NULL,input_tokens INTEGER,output_tokens INTEGER,reasoning_tokens INTEGER,failed INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS nas_token_usage_time ON nas_token_usage(provider,model,started_at); CREATE TABLE IF NOT EXISTS nas_token_tracking(id INTEGER PRIMARY KEY CHECK(id=1),since_ms INTEGER NOT NULL)");
  db.prepare("INSERT OR IGNORE INTO nas_token_tracking VALUES(1,?)").run(now());
  const validTokens=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000?n:null;
  const usageCols=new Set(db.prepare("PRAGMA table_info(nas_token_usage)").all().map(c=>c.name));
  for(const [name,type] of [["headers_ms","INTEGER"],["first_output_ms","INTEGER"],["actual_model","TEXT"],["kind","TEXT"],["streamed","INTEGER"]])if(!usageCols.has(name))db.exec("ALTER TABLE nas_token_usage ADD COLUMN "+name+" "+type);
  const duration=v=>Number.isFinite(v)&&v>=0?Math.round(v):null;
  function recordUsage({provider,model,source,startedAt,usage,failed,headersMs,firstOutputMs,actualModel,kind,streamed}){
    if(!PROVIDERS.includes(provider)||typeof model!=="string"||!["chat","brain-lab","memory","briefing","coding"].includes(source))return;
    const t=now();
    db.prepare("INSERT INTO nas_token_usage(provider,model,source,started_at,finished_at,input_tokens,output_tokens,reasoning_tokens,failed,headers_ms,first_output_ms,actual_model,kind,streamed) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(provider,model,source,startedAt,t,validTokens(usage?.inputTokens),validTokens(usage?.outputTokens),validTokens(usage?.reasoningTokens),failed?1:0,duration(headersMs),duration(firstOutputMs),typeof actualModel==="string"&&/^[\w./:-]{1,160}$/.test(actualModel)?actualModel:null,typeof kind==="string"&&/^[a-z-]{1,40}$/.test(kind)?kind:null,typeof streamed==="boolean"?+streamed:null);
    // Thirty days of numeric request metadata is plenty for rolling windows.
    db.prepare("DELETE FROM nas_token_usage WHERE started_at<?").run(t-30*86400000);
  }
  function tokenUsage(){
    const t=now(),since=db.prepare("SELECT since_ms AS since FROM nas_token_tracking WHERE id=1").get().since;
    const windows=[["minute",t-60000],["hour",t-3600000],["day",t-86400000],["utcToday",Math.floor(t/86400000)*86400000]];
    const sum=(provider,model,from,source=null)=>db.prepare("SELECT count(*) AS calls,coalesce(sum(input_tokens),0) AS input,coalesce(sum(output_tokens),0) AS output,coalesce(sum(reasoning_tokens),0) AS reasoning,coalesce(sum(failed),0) AS failed,coalesce(sum(input_tokens IS NULL),0) AS missingInput,coalesce(sum(output_tokens IS NULL),0) AS missingOutput FROM nas_token_usage WHERE provider=? AND (? IS NULL OR model=?) AND started_at>? AND (? IS NULL OR source=?)").get(provider,model,model,from,source,source);
    const groups=Object.fromEntries(PROVIDERS.map(provider=>{
      const names=[...new Set([modelFor(provider),...db.prepare("SELECT DISTINCT model FROM nas_token_usage WHERE provider=? AND started_at>?").all(provider,t-86400000).map(r=>r.model)])];
      const aggregate=model=>Object.fromEntries(windows.map(([name,from])=>[name,sum(provider,model,from)]));
      return [provider,{total:aggregate(null),models:Object.fromEntries(names.map(model=>[model,aggregate(model)])),sources:Object.fromEntries(["chat","brain-lab","memory","briefing","coding"].map(source=>[source,sum(provider,modelFor(provider),t-86400000,source)])),quota:quota(provider)}];
    }));
    return {observedAt:t,since,groups};
  }
  const limits={nvidia:30,openrouter:15,gemini:5,groq:30};
  const lastResponse=new Map(),lastRejection=new Map();
  function quota(p,slots=1){
    const t=now(),minuteLimit=["arli","custom"].includes(p)?null:p==="cerebras"?(saved.cerebrasTier==="paid"?1000:5):limits[p],dayLimit=p==="openrouter"?40:p==="groq"?1000:null;
    const cooldownUntil=db.prepare("SELECT until_ms FROM nas_provider_cooldown WHERE provider=?").get(p)?.until_ms??0;
    const {n:requestsLastMinute,oldest}=db.prepare("SELECT count(*) AS n,min(started_at) AS oldest FROM nas_provider_requests WHERE provider=? AND started_at>?").get(p,t-60000);
    const requestsToday=dayLimit===null?null:db.prepare("SELECT count(*) AS n FROM nas_provider_requests WHERE provider=? AND started_at>=?").get(p,Math.floor(t/86400000)*86400000).n;
    const remainingMinute=minuteLimit===null?null:Math.max(0,minuteLimit-requestsLastMinute),remainingDay=dayLimit===null?null:Math.max(0,dayLimit-requestsToday);
    const reason=cooldownUntil>t?"cooldown":remainingDay!==null&&remainingDay<slots?"local-daily":remainingMinute!==null&&remainingMinute<slots?"local-minute":null;
    return {provider:p,observedAt:t,requestsLastMinute,minuteLimit,remainingMinute,requestsToday,dayLimit,remainingDay,cooldownUntil:cooldownUntil>t?cooldownUntil:null,waitMs:reason==="cooldown"?cooldownUntil-t:reason==="local-minute"?Math.max(1,(oldest??t)+60000-t):reason==="local-daily"?Math.floor(t/86400000+1)*86400000-t:0,reason,lastResponse:lastResponse.get(p)??null,lastRejection:lastRejection.get(p)??null};
  }
  function available(p,slots=1){return quota(p,slots).reason===null;}
  function observe(p,response){
    const record={...response,at:now()};
    lastResponse.set(p,record);
    if(record.status===429)lastRejection.set(p,record);
  }
  function quotaError(p){
    const snapshot=quota(p);
    return Object.assign(invalid("NAS cloud request budget reached: "+(snapshot.reason??"unknown")+". Try again later or select another provider.",429),{code:snapshot.reason??"local-quota",quota:snapshot});
  }
  function reserve(p){
    if(!available(p))throw quotaError(p);
    const t=now();
    db.prepare("DELETE FROM nas_provider_requests WHERE started_at<?").run(t-2*86400000);
    db.prepare("INSERT INTO nas_provider_requests(provider,started_at) VALUES(?,?)").run(p,t);
  }
  function cooldown(p){db.prepare("INSERT INTO nas_provider_cooldown(provider,until_ms) VALUES(?,?) ON CONFLICT(provider) DO UPDATE SET until_ms=excluded.until_ms").run(p,now()+300000);}
  return {inferenceProviderLock,view,active,configFor,modelResidency,briefingConfig,save,refreshArliModels,refreshCustomModels,available,reserve,cooldown,quota,quotaError,observe,recordUsage,tokenUsage,diagnostics:()=>PROVIDERS.map(p=>quota(p))};
}
// A stopped request remains visible in storage, but is not a pending instruction
// for a later turn. The server only permits retrying the latest unanswered
// message, whose cancellation metadata stays in place until retry succeeds.
export function inferenceHistory(messages){
  const active=messages.at(-1);
  return messages.filter(m=>(m===active&&m.role==="user")||
    m.inference?.outcome!=="failed"||m.inference?.errorCode!=="cancelled");
}
export function boundedHistory(messages,budget){
  let remaining=budget;
  const result=[];
  for(const m of [...messages].reverse()){
    if(remaining<=0)break;
    const content=m.content.slice(-Math.min(12000,remaining));
    result.unshift({role:m.role,content});remaining-=content.length;
  }
  // Avoid starting a truncated exchange with an orphan assistant message.
  while(result[0]?.role==="assistant")result.shift();
  return result;
}


