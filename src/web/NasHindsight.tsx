import {useEffect,useState} from "react";
import {Brain,Database,ShieldCheck,Moon,Activity,Archive,History,Save,Plug,Info} from "lucide-react";
import type {NasClient,HindsightSettings,HindsightStatus} from "./nas-client";
import {NasHindsightImport} from "./NasHindsightImport";
import {MemorySection,MemoryField,MemoryToggle,MemoryDisclosure,MemoryMetric} from "./NasMemoryUI";

const settings=(s:HindsightStatus):HindsightSettings=>({backend:s.backend??"legacy",mode:s.mode,retrievalStrategy:s.retrievalStrategy??"on-demand",capture:s.capture,captureCharacter:s.captureCharacter??false,dreams:s.dreams,dailyBatches:s.dailyBatches,dailyDreams:s.dailyDreams});
const engineName=(mode:HindsightSettings["mode"])=>mode==="hindsight"?"Hindsight":"SQLite Legacy";
const backendName=(backend?:HindsightSettings["backend"])=>backend==="local"?"Local":"Cloud";
export function NasHindsight({client,onSaved}:{client:NasClient;onSaved?:()=>Promise<void>}){
  const [status,setStatus]=useState<HindsightStatus|null>(null),[draft,setDraft]=useState<HindsightSettings|null>(null),[saved,setSaved]=useState<HindsightSettings|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState(""),[saving,setSaving]=useState(false);
  useEffect(()=>{let live=true;const load=async()=>{try{const s=await client.hindsight();if(live){setStatus(s);setDraft(d=>d??settings(s));setSaved(d=>d??settings(s));}}catch(e){if(live)setError(String(e));}};void load();const timer=setInterval(()=>void load(),5000);return()=>{live=false;clearInterval(timer);};},[client]);
  async function switchObsidian(enabled:boolean){
    setSaving(true);setError("");setNotice("");
    try{
      const s=await client.setObsidianOnly(enabled);
      setStatus(s);setDraft(settings(s));setSaved(settings(s));
      await onSaved?.();
    }catch(e){setError(String(e));}finally{setSaving(false);}
  }
  async function action(save:boolean){
    setSaving(true);setError("");setNotice("");
    try{
      const s=save&&draft?await client.saveHindsight(draft):await client.probeHindsight(draft?.backend);
      if(save||!s.selectedBackend||s.selectedBackend===s.backend)setStatus(previous=>({...previous,...s}));
      if(save){const next=settings(s);setDraft(next);setSaved(next);await onSaved?.();setNotice("Memory settings saved.");}
      else setNotice(backendName(s.backend)+" connection: "+(s.lastProbe===null?"untested":s.lastProbe?"healthy":"unavailable")+".");
    }catch(e){setError(String(e));}finally{setSaving(false);}
  }
  if(!draft||!status)return <p className="settings-note">{error||"Loading memory engine..."}</p>;
  const change=(patch:Partial<HindsightSettings>)=>{setDraft(d=>d?{...d,...patch}:d);setNotice("");};
  const hindsight=draft.mode==="hindsight",dirty=JSON.stringify(draft)!==JSON.stringify(saved);
  const disabled=saving||!hindsight;
  const connection=status.lastProbe===null?"Untested":status.lastProbe?"Healthy":"Unavailable";
  const obsidian=(status.obsidianAvailable||status.obsidianOnly)&&<MemorySection title="Obsidian only" icon={<Database size={18}/>}
    description="Use Foundations, this chat and approved Dungeon Markdown. Pause Hindsight, SQLite recall, learning, imports, audits and dreams.">
    <MemoryToggle label="Use Obsidian only" checked={!!status.obsidianOnly} disabled={saving||dirty}
      help={dirty?"Save your pending settings first.":status.obsidianOnly?"Switch off to resume "+engineName(status.mode)+" with its saved settings.":"Applies immediately to chat and Brain Lab. Set Web research to Off first."}
      onChange={enabled=>void switchObsidian(enabled)}/>
  </MemorySection>;
  if(status.obsidianOnly)return <div className="nas-mem-workspace nas-mem-settings">
    {obsidian}
    <p className="nas-mem-help">Start a fresh chat to avoid earlier replies influencing the baseline. Both memory libraries remain intact.</p>
    {error&&<p role="alert">{error}</p>}
  </div>;
  return <div className="nas-mem-workspace nas-mem-settings">
    {obsidian}
    <div className="nas-mem-overview"><span className="nas-mem-icon nas-mem-icon-large"><Brain size={24}/></span><div><small>Active memory engine</small><h2>{engineName(status.mode)}</h2><p>{status.mode==="hindsight"?backendName(status.selectedBackend??status.backend)+" retrieval · Beholder":"Original memory library · Beholder"}</p></div><span className="nas-mem-state">{status.busy?"Processing":"Idle"}</span></div>
    <MemorySection title="Memory engine" icon={<Database size={18}/>} description="One active engine. Both libraries stay intact.">
      <MemoryField label="Engine"><select disabled={saving} value={draft.mode} onChange={e=>change({mode:e.target.value as HindsightSettings["mode"]})}><option value="sqlite">SQLite Legacy</option><option value="hindsight">Hindsight</option></select></MemoryField>
      <MemoryField label="Hindsight backend" help="Local retrieval runs embeddings and reranking on Beholder."><select disabled={saving} value={draft.backend??"legacy"} onChange={e=>change({backend:e.target.value as HindsightSettings["backend"]})}><option value="legacy">Original cloud retrieval</option><option value="local">Local retrieval (BGE + FlashRank)</option></select></MemoryField>
      <MemoryField label="Retrieval strategy" help={draft.retrievalStrategy==="automatic"?"Recall before every turn.":"The native agent recalls memories when needed."}><select disabled={disabled} value={draft.retrievalStrategy??"on-demand"} onChange={e=>change({retrievalStrategy:e.target.value as HindsightSettings["retrievalStrategy"]})}><option value="on-demand">On demand (native agent)</option><option value="automatic">Automatic before each turn</option></select></MemoryField>
      <MemoryDisclosure title="How engine switching works" icon={<Info size={16}/>}><p>Only the selected engine learns and retrieves. Neither falls back to the other. SQLite Legacy preserves its library and queued extraction jobs; original chat history is shared. Import is optional and explicit.</p><p>Hindsight backends have separate databases, queues and dream history. Switching does not migrate data. Brain Lab uses the selected Hindsight backend even when SQLite is active.</p><p>On demand starts without SQLite pins or canon. Compatibility agents retrieve owner memories automatically. New captures retain original message timestamps; previously stored memories are not rewritten.</p></MemoryDisclosure>
    </MemorySection>
    <MemorySection title="Memory capture" icon={<ShieldCheck size={18}/>} description={hindsight?"Choose what Hindsight is allowed to learn.":"Hindsight capture is inactive in SQLite Legacy mode."}>
      {status.privacyMode==="personal"&&<p className="nas-mem-help">Personal memory mode is enabled on the NAS. Eligible private owner excerpts, including health, financial and belief topics, may be sent to Arli for extraction. Credentials and selected identifiers are blocked, but filtering cannot guarantee confidentiality. Character capture and historical import keep the existing filter.</p>}
      <MemoryToggle label="Remember me" help="Store privacy-filtered owner conversation excerpts." checked={draft.capture} disabled={disabled} onChange={capture=>change({capture})}/>
      <MemoryToggle label="Remember Mikan" help="Learn fictional character preferences and identity from her replies." checked={draft.captureCharacter??false} disabled={disabled} onChange={captureCharacter=>change({captureCharacter})}/>
      <p className="nas-mem-help">Learning, consolidation and dreams can use the configured cloud LLM, even with local retrieval.</p>
      <MemoryDisclosure title="Privacy & storage" icon={<ShieldCheck size={16}/>}><p>Capture permissions are independent of SQLite Legacy. Character capture is separately opt-in and sends privacy-filtered assistant replies to its character bank. Both permissions are off until enabled, except previously approved owner capture.</p><p>Original cloud retrieval sends queries to configured cloud services. Privacy filtering does not guarantee anonymization. Do not enable capture for sensitive information.</p><p>Deleting a chat does not delete separately retained Hindsight documents. Use its private management interface to remove them. Historical import requires separate explicit approval.</p></MemoryDisclosure>
    </MemorySection>
    <MemorySection title="Dreaming & limits" icon={<Moon size={18}/>} description="Background reflection while Mikan is idle.">
      <MemoryToggle label="Dream mode" help="Refresh mental models after 30 minutes of inactivity." checked={draft.dreams} disabled={disabled} onChange={dreams=>change({dreams})}/>
      <div className="nas-mem-grid"><MemoryField label="Retain / day" help="1–24 submissions"><input type="number" disabled={saving} min={1} max={24} value={draft.dailyBatches} onChange={e=>change({dailyBatches:Number(e.target.value)})}/></MemoryField><MemoryField label="Dreams / day" help="0–3 submissions"><input type="number" disabled={saving} min={0} max={3} value={draft.dailyDreams} onChange={e=>change({dailyDreams:Number(e.target.value)})}/></MemoryField></div>
      <p className="nas-mem-help">Daily limits reset at UTC midnight. They count submissions, not tokens or internal consolidation calls. In-flight work may continue during chat.</p>
    </MemorySection>
    <section className="nas-mem-card nas-mem-save"><div><strong>{dirty?"Unsaved changes":"Memory settings"}</strong><small>{dirty?"Save to apply your choices.":"Your saved settings are active."}</small></div><div className="nas-mem-actions"><button type="button" className="secondary-action" disabled={saving} onClick={()=>void action(false)}><Plug size={16}/> Test connection</button><button type="button" className="save-button" disabled={saving} onClick={()=>void action(true)}><Save size={16}/> {saving?"Working…":"Save settings"}</button></div>{notice&&<p className="nas-mem-help" role="status">{notice}</p>}{error&&<p className="memory-error" role="alert">{error}</p>}</section>
    <MemorySection title="Memory status" icon={<Activity size={18}/>} description={status.busy?"Mikan is processing memories…":"Live background activity"}>
      <div className="nas-mem-grid nas-mem-metrics">
        <MemoryMetric label="Connection" value={connection} tone={status.lastProbe===null?undefined:status.lastProbe?"good":"bad"}/>
        <MemoryMetric label="Last recall" value={status.lastRecallMs===null?"Not measured":(status.lastRecallMs/1000).toFixed(2)+"s"}/>
        <MemoryMetric label="Queued" value={status.queued}/>
        <MemoryMetric label="Uncertain" value={status.uncertain} tone={status.uncertain?"warn":undefined}/>
        <MemoryMetric label="Batches today" value={status.batchesToday+" / "+status.dailyBatches}/>
        <MemoryMetric label="Dreams today" value={status.dreamsToday+" / "+status.dailyDreams}/>
      </div>
      {status.lastError&&<p className="memory-error" role="status">{status.lastError}</p>}
      <MemoryDisclosure title="Recall & backend details"><p>Selected backend: {backendName(status.selectedBackend??status.backend)} · Displayed backend: {backendName(status.backend)} · Engine: {engineName(status.mode)}</p>{status.lastRecallBanks?.map(b=><div className="nas-mem-log-row" key={b.bank}><strong>{b.bank} recall · {b.status}</strong><small>{(b.elapsedMs/1000).toFixed(2)}s · {b.count} memories</small>{b.diagnostic&&<pre>{JSON.stringify(b.diagnostic,null,2)}</pre>}</div>)}</MemoryDisclosure>
    </MemorySection>
    <MemoryDisclosure title="Import existing memories" description="Optional copy from SQLite Legacy" icon={<Archive size={18}/>}><NasHindsightImport client={client} active={status.selectedBackend==="local"&&status.mode==="hindsight"&&status.backend==="local"} dailyBatches={status.dailyBatches} batchesToday={status.batchesToday}/></MemoryDisclosure>
    <MemoryDisclosure title="Mental models" description={status.models.length?status.models.length+" cached summaries":"No cached summaries yet"} icon={<Moon size={18}/>}><p className="nas-mem-help">Derived context from dreams, not verified facts.</p>{status.models.map(m=><MemoryDisclosure key={m.id} title={m.name} description={m.lastRefreshedAt??"Not refreshed"}><p className="nas-mem-pre">{m.content}</p></MemoryDisclosure>)}</MemoryDisclosure>
    <MemoryDisclosure title="Recent background activity" description={status.runs.length+" recent operations"} icon={<History size={18}/>}>{status.runs.length===0&&<p>No recent operations.</p>}{status.runs.map((r,i)=><MemoryDisclosure key={r.at+":"+i} title={r.kind+" · "+r.status} description={new Date(r.at).toLocaleString()+(r.modelId?" · "+r.modelId:"")}><pre>{JSON.stringify(r.detail,null,2)}</pre></MemoryDisclosure>)}</MemoryDisclosure>
  </div>;
}
