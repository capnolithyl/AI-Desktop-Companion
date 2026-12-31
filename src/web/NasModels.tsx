import {useState,useEffect} from "react";
import {Cpu,KeyRound,Copy,Check} from "lucide-react";
import type {NasClient,NasModels as Models,ProviderEntry,NasModelPatch,CloudProvider,TokenUsage,TokenWindows} from "./nas-client";
import {MemoryDisclosure,MemoryToggle} from "./NasMemoryUI";
import {NasModelPicker} from "./NasModelPicker";
import {providerNames as names} from "./nas-model-catalog";
function ProviderForm({entry,selected,client,onChanged,busy,cerebrasTier}:{entry:ProviderEntry;cerebrasTier?:"trial"|"paid";selected:boolean;client:NasClient;onChanged:(models:Models)=>void;busy:boolean}){
  const [model,setModel]=useState(entry.model);
  const [lastSavedModel,setLastSavedModel]=useState(entry.model);
  useEffect(()=>{if(entry.model!==lastSavedModel){setModel(entry.model);setLastSavedModel(entry.model);}},[entry.model,lastSavedModel]);
  const [baseUrl,setBaseUrl]=useState(entry.baseUrl??"");
  const [customNativeTools,setCustomNativeTools]=useState(entry.customNativeTools??true);
  useEffect(()=>{setBaseUrl(entry.baseUrl??"");setCustomNativeTools(entry.customNativeTools??true);},[entry.baseUrl,entry.customNativeTools]);
  const [key,setKey]=useState("");
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  async function save(patch:NasModelPatch){
    setSaving(true);setMessage("");
    try{onChanged(await client.saveModels(patch));setKey("");setMessage("Saved on Beholder.");}
    catch(e){setMessage(e instanceof Error?e.message:String(e));}
    finally{setSaving(false);}
  }
  async function refreshArli(){setSaving(true);setMessage("");try{onChanged(await client.refreshArliModels());setMessage("Account model list refreshed.");}catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setSaving(false);}}
  async function refreshCustom(){setSaving(true);setMessage("");try{onChanged(await client.refreshCustomModels());setMessage("Available models refreshed.");}catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setSaving(false);}}
  const custom=entry.provider==="custom";
  const patch:NasModelPatch={provider:entry.provider,...(custom&&!model.trim()?{}:{model:model.trim()}),...(key.trim()?{apiKey:key.trim()}:{}),...(custom?{baseUrl:baseUrl.trim(),customNativeTools}:{})};
  return <section className="control-form-section">
    <strong>{names[entry.provider]} {selected?"· Active":""}</strong>
    <p>{entry.configured?"Key configured ("+entry.credentialSource+")":"No API key configured"}</p>
    {custom&&<><label className="setting-field">API base URL <input type="url" value={baseUrl} onChange={e=>{setBaseUrl(e.target.value);if(e.target.value.trim()!==(entry.baseUrl??""))setModel("");}} placeholder="https://api.example.com/v1" maxLength={300} spellCheck={false} autoCapitalize="none"/></label><small>Trusted HTTPS API base, including its version path. Mikan appends /models and /chat/completions. Do not include a key in the URL. Chat and selected memories are sent to this provider; usage may cost money. Changing the endpoint requires entering a key again.</small><MemoryToggle label="Native tools" help="Requires a compatible model." checked={customNativeTools} onChange={setCustomNativeTools}/></>}
    <div className="nas-model-field"><span>Model</span><NasModelPicker label={"Choose "+names[entry.provider]+" model"} entries={[entry]} current={{provider:entry.provider,model}} disabled={saving||busy} onSelect={c=>setModel(c.model)}/></div>
    {(["arli","openrouter","gemini","custom"].includes(entry.provider))&&<label className="setting-field">Exact model ID <input value={model} onChange={e=>setModel(e.target.value)} maxLength={120} spellCheck={false} autoCapitalize="none"/></label>}
    {entry.provider==="arli"&&<><button className="secondary-action" disabled={saving||busy||!entry.configured} onClick={()=>void refreshArli()}>Load available Arli models</button><small>Save your key first. Choose a model from the searchable picker or enter an exact model ID. One generation at a time; no local RPM cap. Native tool behavior depends on the selected model. Keep API key overrides off for reliable tests.</small></>}
    {custom&&<><button className="secondary-action" disabled={saving||busy||!entry.configured||!!key.trim()||baseUrl.trim()!==(entry.baseUrl??"")} onClick={()=>void refreshCustom()}>Load available models</button><small>Save the connection first. If /models is unsupported, enter the exact model ID manually.</small></>}
    {entry.provider==="openrouter"&&<small>Free routes only: openrouter/free or a model ending in :free.</small>}
    {entry.provider==="groq"&&<small>Use an API key from a free Groq organization. Free-tier token limits apply; no automatic upgrade or paid fallback.</small>}
    {entry.provider==="cerebras"&&<><small>GPT-OSS-120B · trial credits or paid usage, depending on your Cerebras account. No automatic purchase or fallback.</small><label className="setting-field">Local request budget<select value={cerebrasTier??"trial"} disabled={saving||busy} onChange={e=>void save({provider:"cerebras",cerebrasTier:e.target.value as "trial"|"paid"})}><option value="trial">Trial · 5 requests/min</option><option value="paid">Paid · 1,000 requests/min</option></select><small>Match your actual Cerebras plan. This only changes Beholder admission limits; it does not change your billing plan.</small></label></>}
    <label className="setting-field"><span><KeyRound size={14}/> New API key (optional)</span><input type="password" autoComplete="new-password" value={key} maxLength={512} placeholder="Leave blank to keep current key" onChange={e=>setKey(e.target.value)}/></label>
    <div className="nas-profile-actions"><button className="secondary-action" disabled={saving||busy} onClick={()=>void save(patch)}>Save</button>
      <button className="save-button" disabled={saving||busy||(!entry.configured&&!key.trim())||(custom&&(!baseUrl.trim()||!model.trim()))} onClick={()=>void save({...patch,select:true})}>Save &amp; select</button>
      {entry.credentialSource==="nas"&&<button className="secondary-action" disabled={saving||busy} onClick={()=>void save({provider:entry.provider,clearKey:true})}>Remove saved key</button>}
    </div>
    <small>Text chat only in this NAS build. Native tool support not yet verified.</small>
    {message&&<p role="status">{message}</p>}
  </section>;
}
export function NasTokenUsage({client,models,compact=false}:{client:NasClient;models:Models;compact?:boolean}){
  const [data,setData]=useState<TokenUsage|null>(null),[error,setError]=useState(false),[scope,setScope]=useState<"model"|"provider">("model");
  useEffect(()=>{
    let live=true,pending=false;
    const refresh=async()=>{if(pending||document.visibilityState==="hidden")return;pending=true;try{const next=await client.tokenUsage();if(live){setData(next);setError(false);}}catch{if(live)setError(true);}finally{pending=false;}};
    void refresh();const timer=window.setInterval(()=>void refresh(),5000);
    document.addEventListener("visibilitychange",refresh);
    return()=>{live=false;window.clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[client]);
  const [copyState,setCopyState]=useState<"idle"|"copied"|"failed">("idle");
  useEffect(()=>{if(copyState==="idle")return;const timer=window.setTimeout(()=>setCopyState("idle"),3000);return()=>window.clearTimeout(timer);},[copyState]);
  const group=data?.groups[models.provider],windows=scope==="provider"?group?.total:group?.models[models.model];
  async function copyUsage(){
    if(!data||!group)return;
    // Use the already displayed snapshot so mobile clipboard writes remain
    // within the user gesture. Explicitly select safe metering fields.
    const snapshot={
      schema:"mikan-inference-usage",version:1,
      observedAt:new Date(data.observedAt).toISOString(),
      trackingSince:new Date(data.since).toISOString(),
      provider:models.provider,model:models.model,scope,
      reasoningEffort:models.reasoningEffort??null,historyChars:models.historyChars,
      ...(models.provider==="cerebras"?{localTier:models.cerebrasTier??"trial"}:{}),
      selectedModel:group.models[models.model]??null,
      providerTotals:group.total,models:group.models,
      selectedModelSourceBreakdown24h:group.sources,
      quota:group.quota,
      staleSnapshot:error,
      note:"Provider-reported Beholder usage; rolling minute/hour/day, UTC today. Output includes reported reasoning, not counted twice. Missing token counts and rejected requests may make totals incomplete."
    };
    try{await navigator.clipboard.writeText(JSON.stringify(snapshot,null,2));setCopyState("copied");}
    catch{setCopyState("failed");}
  }
  const fmt=(n:number)=>n.toLocaleString(),labels:Record<keyof TokenWindows,string>={minute:"1 min",hour:"1 hour",day:"24 hours",utcToday:"Today (UTC)"};
  const groqLimit=models.provider==="groq"&&scope==="model"?8000:null;
  const table=windows?<><table className="nas-token-table"><thead><tr><th>Window</th><th>Input</th><th>Output</th></tr></thead><tbody>{(["minute","hour","day","utcToday"] as const).map(key=>{const v=windows[key];return <tr key={key}><th scope="row">{labels[key]}</th><td title={v.missingInput+" calls without input counts"}>{fmt(v.input)}{v.missingInput?"*":""}</td><td title={v.missingOutput+" calls without output counts"}>{fmt(v.output)}{v.missingOutput?"*":""}</td></tr>;})}</tbody></table>
    {groqLimit!==null&&<div className="nas-token-meter"><progress max={groqLimit} value={Math.min(groqLimit,windows.minute.input+windows.minute.output)} aria-label="Recorded tokens against advertised Groq free tier limit"/><small>{fmt(windows.minute.input+windows.minute.output)} / 8,000 tokens · free-tier reference</small></div>}
    <small>{windows.minute.calls} calls in the past minute{models.provider==="cerebras"&&group?" / "+group.quota.minuteLimit+" local RPM":""} · {windows.day.failed} failed calls / 24h</small>
    {windows.day.missingInput+windows.day.missingOutput>0&&<small>* Partial totals: some calls did not return usage. Failed requests may have consumed tokens.</small>}</>:<small>{error?"Token tracker unavailable.":"Loading token usage…"}</small>;
  const body=<><div className="nas-token-heading"><strong>Token usage</strong><button type="button" className="nas-token-copy" disabled={!data||!group} aria-label="Copy inference usage" title="Copy inference usage as JSON" onClick={()=>void copyUsage()}>{copyState==="copied"?<Check size={13}/>:<Copy size={13}/>}<span>{copyState==="copied"?"Copied!":"Copy"}</span></button></div>{!compact&&<div className="nas-token-heading"><select aria-label="Token usage scope" value={scope} onChange={e=>setScope(e.target.value as "model"|"provider")}><option value="model">Selected model</option><option value="provider">All models on provider</option></select></div>}{table}<span className="nas-token-copy-feedback" role="status">{copyState==="failed"?"Clipboard unavailable. Try opening Mikan in a secure browser context.":copyState==="copied"?"Inference usage copied.":""}</span>
    {group?.quota.reason==="cooldown"&&<small className="nas-token-warning">Provider cooldown · {Math.ceil(group.quota.waitMs/1000)}s remaining</small>}
    {!compact&&group&&scope==="model"&&<><div className="nas-token-heading"><strong>24-hour breakdown</strong></div><table className="nas-token-table"><thead><tr><th>Source</th><th>Input</th><th>Output</th></tr></thead><tbody>{(["chat","brain-lab","memory"] as const).map(key=><tr key={key}><th scope="row">{({chat:"Chat & research","brain-lab":"Brain Lab",memory:"Memory worker"})[key]}</th><td>{fmt(group.sources[key].input)}{group.sources[key].missingInput?"*":""}</td><td>{fmt(group.sources[key].output)}{group.sources[key].missingOutput?"*":""}</td></tr>)}</tbody></table></>}
    {!compact&&data&&<small>Tracking since {new Date(data.since).toLocaleString()}. Rolling minute/hour/24h windows use request start times. Today uses UTC. Output includes reasoning when reported; reasoning is not added twice. Recorded Beholder usage, not your provider's remaining balance or other apps' usage.</small>}{error&&data&&<small>Refresh failed; showing last recorded snapshot.</small>}</>;
  return <div className={"nas-token-usage"+(compact?" compact":"")}>{body}</div>;
}
export function NasModels({models,client,onChanged,busy}:{models:Models;client:NasClient;onChanged:(models:Models)=>void;busy:boolean}){
  const localEngine=models.localEngine==="radiance"?"Radiance":"Strata";
  const [notice,setNotice]=useState("");
  const [saving,setSaving]=useState(false);
  const [tab,setTab]=useState<CloudProvider|"usage"|"budgets">(models.provider);
  const saveCompaction=async(patch:{autoCompaction?:boolean;compactionThresholdChars?:number;compactionTargetTokens?:number})=>{setSaving(true);setNotice("");try{onChanged(await client.saveModels({provider:"custom",...patch}));}catch(error){setNotice(String(error));}finally{setSaving(false);}};
  return <div className="nas-mem-workspace nas-control-stack nas-model-settings">
    {models.inferenceProviderLock==="arli"&&<p role="status">NAS inference locked to Arli. Other provider settings are retained but cannot be selected. Hindsight server routing is configured separately.</p>}
    {models.inferenceProviderLock==="custom"&&<p role="status">NAS inference locked to local {localEngine}. No automatic cloud fallback. Endpoint and allowed models are configured by the NAS host; Hindsight routing is separate.</p>}
    <div className="control-page-note"><Cpu size={20}/> {models.inferenceProviderLock==="custom"?"Local inference requires the PC to be running.":"Cloud inference runs independently of your PC."} Keys are never returned to the browser.</div>
    <div className="nas-provider-tabs" role="group" aria-label="Models and provider sections">
      {models.providers.map(entry=><button key={entry.provider} type="button" aria-pressed={tab===entry.provider} onClick={()=>setTab(entry.provider)}><strong>{models.inferenceProviderLock==="custom"&&entry.provider==="custom"?localEngine:names[entry.provider]}</strong><small>{models.provider===entry.provider?"Active":entry.configured?"Configured":"No key"}</small></button>)}
      <button type="button" aria-pressed={tab==="usage"} onClick={()=>setTab("usage")}><strong>Usage</strong><small>Token tracker</small></button>
      <button type="button" aria-pressed={tab==="budgets"} onClick={()=>setTab("budgets")}><strong>Budgets</strong><small>Context &amp; limits</small></button>
    </div>
    {tab==="usage"&&<section className="control-form-section"><NasTokenUsage client={client} models={models}/></section>}
    {models.providers.map(entry=><div key={entry.provider} hidden={tab!==entry.provider} className="nas-provider-pane">{models.inferenceProviderLock==="custom"&&entry.provider==="custom"?<div><strong>Local {localEngine} · Active</strong>{entry.models.length>1?<label className="setting-field">Active model<select value={entry.model} disabled={saving||busy} onChange={async e=>{setSaving(true);setNotice("");try{onChanged(await client.saveModels({provider:"custom",model:e.target.value,select:true}));}catch(error){setNotice(String(error));}finally{setSaving(false);}}}>{entry.models.map(model=><option key={model} value={model}>{model}</option>)}</select></label>:<p>{entry.model}</p>}<small>{entry.baseUrl}</small><p><small>Selection applies to the next reply; the inference engine handles loading.</small></p>{notice&&<p role="alert">{notice}</p>}</div>:<ProviderForm entry={entry} cerebrasTier={models.cerebrasTier} selected={models.provider===entry.provider} client={client} onChanged={onChanged} busy={busy}/> }</div>)}
    {tab==="budgets"&&<section className="control-form-section">
      <label className="setting-field">Recent conversation character budget<select value={models.historyChars} disabled={saving||busy} onChange={async e=>{setSaving(true);setNotice("");try{onChanged(await client.saveModels({provider:models.provider,historyChars:Number(e.target.value)}));}catch(error){setNotice(String(error));}finally{setSaving(false);}}}>{[16000,32000,64000].map(n=><option key={n} value={n}>{n.toLocaleString()} characters</option>)}</select></label>
      <small>This is a history budget, not an exact model token window. Retrieved memories and instructions are additional.</small>
      {models.inferenceProviderLock==="custom"&&models.autoCompaction!==undefined&&<div>
        <label className="setting-field"><span>Automatic context compaction</span><input type="checkbox" checked={models.autoCompaction} disabled={saving||busy} onChange={e=>void saveCompaction({autoCompaction:e.target.checked})}/></label>
        <small>Local only. Older exchanges become a conversation checkpoint; original chats remain unchanged. Turning this off restores the normal sliding history.</small>
        <label className="setting-field">Compact after<select value={models.compactionThresholdChars??24000} disabled={saving||busy||!models.autoCompaction} onChange={e=>void saveCompaction({compactionThresholdChars:Number(e.target.value)})}>{[16000,24000,32000,48000].map(n=><option key={n} value={n}>{n.toLocaleString()} characters (~{(n/4000).toFixed(0)}k tokens)</option>)}</select></label>
        <label className="setting-field">Checkpoint token target<select value={models.compactionTargetTokens??2000} disabled={saving||busy||!models.autoCompaction} onChange={e=>void saveCompaction({compactionTargetTokens:Number(e.target.value)})}>{[1000,1500,2000,2500,3000].map(n=><option key={n} value={n}>{n.toLocaleString()} tokens</option>)}</select></label>
        <small>Compacts no later than the recent-history budget and retains the latest two exchanges when they fit. Compaction uses additional local inference; target sizes and character-based token estimates are not exact tokenizer counts.</small>
      </div>}
      <label className="setting-field">Arli completion budget<select value={models.arliCompletionTokens??16384} disabled={saving||busy} onChange={async e=>{setSaving(true);setNotice("");try{onChanged(await client.saveModels({provider:"arli",arliCompletionTokens:Number(e.target.value)}));}catch(error){setNotice(String(error));}finally{setSaving(false);}}}>{[4096,8192,16384,32768].map(n=><option key={n} value={n}>{n.toLocaleString()} tokens</option>)}</select></label>
      <small>Per foreground model call, including hidden reasoning. Actual limits and quota depend on the selected model. Larger limits do not force longer answers.</small>
      {([{key:"arliFirstOutputSeconds",label:"Arli first-output timeout",value:models.arliFirstOutputSeconds??90,help:"Maximum wait for the first model output (including tool calls or visible reasoning tokens). For non-streamed replies this is the full response deadline."},{key:"arliStreamIdleSeconds",label:"Arli streaming idle timeout",value:models.arliStreamIdleSeconds??60,help:"Maximum gap between model output chunks after generation starts. Active generation can continue without the former fixed five-minute limit."}] as const).map(field=><div key={field.key}><label className="setting-field">{field.label}<select value={field.value} disabled={saving||busy} onChange={async e=>{setSaving(true);setNotice("");try{onChanged(await client.saveModels({provider:"arli",[field.key]:Number(e.target.value)}));}catch(error){setNotice(String(error));}finally{setSaving(false);}}}>{[15,30,45,60,90,120,180,300,600].map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label><small>{field.help}</small></div>)}
      <small>Per foreground model call, not the entire chat. Approval waiting time and background memory requests are unaffected. Provider or proxy limits may be shorter.</small>
      <MemoryDisclosure title="Provider budgets & safeguards"><p>NAS safeguards: NVIDIA 30 requests/min, OpenRouter 15/min and 40 per UTC day, Gemini 5/min, Groq 30/min and 1,000 per UTC day, Cerebras 5/min (trial) or 1,000/min (paid), Arli one concurrent generation (no local RPM/day cap), custom API uses upstream limits (no assumed local RPM/day cap). Chat and automatic learning share these budgets. Provider limits may be lower; HTTP 429 pauses that provider for five minutes, with no automatic retry.</p>
      <p>Keys entered here are stored in a restricted server-side file on Beholder, included in private NAS backups. Gemini access depends on your API project's billing and quota settings.</p></MemoryDisclosure>
      {notice&&<p role="alert">{notice}</p>}
    </section>}
  </div>;
}

