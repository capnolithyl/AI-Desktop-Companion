import {useEffect,useRef,useState} from "react";
import {ShieldCheck,Download,Upload,Check,ChevronDown} from "lucide-react";
import type {NasClient,AuditStatus,AuditSettings,AuditBatch,AuditFinding} from "./nas-client";
import {MemoryDisclosure,MemoryField,MemoryMetric,MemoryToggle} from "./NasMemoryUI";
import {saveNasJsonText} from "./nas-json-export";

const actionable=(f:AuditFinding)=>f.status==="pending"&&(f.action==="correct"||f.action==="retire");
const key=(f:AuditFinding)=>f.bank+":"+f.id;
const labels={correct:"Suggested correction",retire:"Suggested retirement",review:"Needs your judgment"};
export function NasMemoryAuditor({client,backend,onChanged,onInspect}:{client:NasClient;backend:"legacy"|"local";onChanged:()=>void;onInspect:(bank:string,text:string)=>void}){
  const [open,setOpen]=useState(false),[status,setStatus]=useState<AuditStatus|null>(null),[draft,setDraft]=useState<AuditSettings|null>(null),[working,setWorking]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const [batch,setBatch]=useState<AuditBatch|null>(null),[chosen,setChosen]=useState<string[]>([]),[importText,setImportText]=useState("");
  const file=useRef<HTMLInputElement>(null);
  async function refresh(){const next=await client.memoryAudit();if(next.backend===backend){setStatus(next);setDraft(v=>v??next.settings);}}
  useEffect(()=>{let live=true,polling=false;const poll=async()=>{if(polling)return;polling=true;try{const s=await client.memoryAudit();if(live&&s.backend===backend){setStatus(s);setDraft(v=>v??s.settings);}}catch(e){if(live)setError(String(e));}finally{polling=false;}};void poll();const timer=window.setInterval(()=>void poll(),open?6000:20000);return()=>{live=false;window.clearInterval(timer);};},[client,backend,open]);
  const busy=working||!!status?.running;
  async function perform(fn:()=>Promise<void>){setWorking(true);setError("");setNotice("");try{await fn();await refresh();}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setWorking(false);}}
  const prepare=()=>perform(async()=>{const b=await client.auditAction<AuditBatch>(backend,"export");if(!b.records.length){setNotice("No new exportable memories found.");return;}setBatch(b);setNotice(b.records.length+" memories ready. Tap Save batch, then upload it to ChatGPT.");});
  function download(){if(!batch)return;try{saveNasJsonText("mikan-nas-brain-audit-"+batch.batchId+".json",JSON.stringify(batch));setNotice("Save requested. Upload that JSON to ChatGPT.");}catch(e){setError(String(e));}}
  const importReview=(value:unknown)=>perform(async()=>{await client.auditAction(backend,"import",{file:value});setBatch(null);setImportText("");setChosen([]);setNotice("Review imported. No memories have been changed. Approve the suggestions below.");});
  async function readFile(f:File|undefined){if(!f)return;if(f.size>256*1024){setError("Review file is too large.");return;}try{await importReview(JSON.parse(await f.text()));}catch{setError("Invalid review JSON.");}}
  function saveSettings(){if(!draft)return;const consent=!draft.enabled||window.confirm("Allow the selected reviewer to receive stored memories and available original messages, including private information? Active model follows future provider changes. Cloud usage may consume quota or credits. No memory edits are automatic.");if(!consent)return;void perform(async()=>{const next=await client.auditAction(backend,"settings",{settings:{...draft,consent:true}});setDraft(next.settings);setNotice(draft.enabled?"Automatic reviews enabled.":"Automatic reviews paused.");});}
  async function resolve(action:"approve"|"dismiss",findings:AuditFinding[]){
    if(!findings.length)return;
    if(!window.confirm(action==="approve"?"Apply "+findings.length+" selected memory correction(s) or retirement(s)? Hindsight may rebuild derived observations.":"Dismiss "+findings.length+" finding(s) without changing memories?"))return;
    await perform(async()=>{const result=await client.auditAction<{results:{id:string;status:string}[]}>(backend,"resolve",{resolution:action,confirm:true,items:findings.map(f=>({bank:f.bank,id:f.id,reviewHash:f.record.reviewHash}))});setChosen([]);setNotice(result.results.map(r=>r.status).join(" · "));onChanged();});
  }
  const findings=status?.findings??[],selected=findings.filter(f=>chosen.includes(key(f))&&actionable(f)).slice(0,16);
  return <section className="nas-mem-card nas-audit-card">
    <header className="nas-mem-section-head"><span className="nas-mem-icon"><ShieldCheck size={20}/></span><div><h3>Memory health</h3><p>Review accuracy before changing memories.</p></div></header>
    <div className="nas-mem-grid"><MemoryMetric label="Review records" value={status?.reviewed??"…"} /><MemoryMetric label="Needs attention" value={status?status.pending:"…"} tone={status?.pending?"warn":undefined}/></div>
    {status?.coverage&&<small>Last scan: {status.coverage.reviewed} / {status.coverage.total} current records reviewed · {status.coverage.remaining} unreviewed{status.coverage.blocked?" · "+status.coverage.blocked+" blocked":""}</small>}
    <button type="button" className="secondary-action" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Close auditor":"Open memory auditor"} <ChevronDown size={16}/></button>
    {open&&<>
      {error&&<p role="alert" className="memory-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
      {status?.lastError&&<p className="nas-mem-help">{status.lastError}</p>}
      {status?.externalPending&&<p className="nas-mem-help">External review is outstanding. Automatic reviews pause until it is imported or canceled.</p>}
      <div className="nas-audit-section"><strong>ChatGPT backup</strong><p className="nas-mem-help">Export a small private batch with source excerpts. Upload it to ChatGPT, then import its decisions. No automatic upload.</p>
      <div className="nas-mem-actions"><button type="button" className="secondary-action" disabled={busy} onClick={()=>void prepare()}><Download size={16}/> {status?.externalPending?"Retrieve batch":"Prepare review batch"}</button>
      {batch&&<button type="button" className="save-button" disabled={working} onClick={download}>Save batch ({batch.records.length})</button>}
      <button type="button" className="secondary-action" disabled={busy||!status?.externalPending} onClick={()=>file.current?.click()}><Upload size={16}/> Import review JSON</button><input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value="";void readFile(f);}}/></div>
      {status?.externalPending&&<><MemoryDisclosure title="Paste review JSON instead"><textarea aria-label="Review JSON" value={importText} onChange={e=>setImportText(e.target.value)} maxLength={256*1024} rows={4}/><button type="button" className="secondary-action" disabled={busy||!importText.trim()} onClick={()=>{try{void importReview(JSON.parse(importText));}catch{setError("Invalid JSON.");}}}>Import pasted review</button></MemoryDisclosure>
      <button type="button" className="secondary-action" disabled={busy} onClick={()=>{if(window.confirm("Cancel this outstanding review batch? Existing memory reviews stay intact."))void perform(async()=>{await client.auditAction(backend,"cancel-export");setBatch(null);});}}>Cancel outstanding batch</button></>}
      </div>
      {draft&&<MemoryDisclosure title="Automatic review settings" description={status?.settings.enabled?"Enabled · runs while idle":"Paused until you enable it"}>
        <MemoryToggle label="Automatic audits" help="Review new and changed memories while Mikan is idle." checked={draft.enabled} disabled={busy} onChange={enabled=>setDraft({...draft,enabled})}/>
        <MemoryField label="Reviewer"><select disabled={busy} value={draft.provider} onChange={e=>setDraft({...draft,provider:e.target.value as AuditSettings["provider"]})}>{draft.provider==="custom"&&<option value="custom">Local Strata · Host-pinned model</option>}<option value="arli">Arli · Saved model</option><option value="nvidia">NVIDIA · Nemotron Ultra 550B</option><option value="groq">Groq · GPT-OSS 20B</option><option value="active">Current chat model</option></select></MemoryField>
        <MemoryField label="Daily batches" help="Up to 4 memories per automatic request. Shared provider quota."><input type="number" min={1} max={24} disabled={busy} value={draft.dailyBatches} onChange={e=>setDraft({...draft,dailyBatches:Number(e.target.value)})}/></MemoryField>
        {status?.nextAttemptAt&&<p className="nas-mem-help">Next eligible attempt: {new Date(status.nextAttemptAt).toLocaleString()}. Runs when idle and quota permits.</p>}
        <small>{status?.batchesToday??0} submitted today (UTC). Failed requests count toward the limit. Failed batches retry after an hour without switching providers. Original source excerpts may contain private information. No provider fallback.</small>
        <button type="button" className="save-button" disabled={busy||draft.dailyBatches<1||draft.dailyBatches>24} onClick={saveSettings}>Save review settings</button>
      </MemoryDisclosure>}
      <div className="nas-audit-section"><strong>Review inbox</strong>
      {!findings.length&&<p className="nas-mem-help">No findings yet. Prepare a batch or enable automatic reviews.</p>}
      {!!findings.filter(actionable).length&&<div className="nas-mem-actions"><button type="button" className="secondary-action" disabled={busy} onClick={()=>setChosen(findings.filter(actionable).slice(0,16).map(key))}>Select first 16</button><button type="button" className="save-button" disabled={busy||!selected.length} onClick={()=>void resolve("approve",selected)}>Approve selected ({selected.length})</button></div>}
      {findings.map(f=><article key={key(f)} className="nas-audit-finding">
        <div className="nas-mem-record-meta">{actionable(f)?<label className="nas-audit-check"><input type="checkbox" checked={chosen.includes(key(f))} disabled={busy} onChange={e=>setChosen(v=>e.target.checked?[...v,key(f)].slice(0,16):v.filter(k=>k!==key(f)))}/><strong>{labels[f.action]}</strong></label>:<strong>{f.status==="pending"?labels[f.action]:f.status==="uncertain"?"Check previous write":"Memory changed"}</strong>}<small>{f.record.memory.type} · {f.bank.endsWith("character")?"Mikan":"Owner"}</small></div>
        <p className="nas-audit-original">{f.record.memory.text}</p>
        {f.correction&&<div className="nas-audit-correction"><small>Proposed wording</small><p>{f.correction}</p></div>}
        <p className="nas-mem-help">{f.reason}</p>
        <MemoryDisclosure title="Evidence & sources">{f.evidence&&<p>Reviewer quote: “{f.evidence}”</p>}{f.record.evidence.map((e,i)=><div key={i}><small>{e.kind} · {e.role} · {e.date??"Unknown date"}{e.truncated?" · excerpt":""}</small><p className="nas-mem-pre">{e.text}</p></div>)}{f.record.sources.map(s=><div key={s.id}><small>Underlying fact</small><p>{s.text}</p><button type="button" className="secondary-action" onClick={()=>onInspect(f.bank,s.text)}>Find source fact</button></div>)}{!f.record.evidence.length&&!f.record.sources.length&&<p>No original evidence available.</p>}</MemoryDisclosure>
        <div className="nas-mem-actions">{actionable(f)&&<button type="button" className="save-button" disabled={busy} onClick={()=>void resolve("approve",[f])}><Check size={15}/> Approve</button>}<button type="button" className="secondary-action" disabled={busy} onClick={()=>onInspect(f.bank,f.record.memory.text)}>Find memory</button><button type="button" className="secondary-action" disabled={busy} onClick={()=>void resolve("dismiss",[f])}>Dismiss</button></div>
      </article>)}
      {status&&status.pending>findings.length&&<small>Showing up to 50 findings. Resolve these to reveal more.</small>}</div>
    </>}
  </section>;
}
