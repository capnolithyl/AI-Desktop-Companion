import {useState} from "react";
import {Check,Download,RotateCw,X} from "lucide-react";
import {saveNasJson,saveNasJsonText,prepareMemoryDiagnostics,hasNativeJsonExport} from "./nas-json-export";
import type {LearningStatus,NasClient} from "./nas-client";

export function NasLearningReviews({status,client,onChanged,diagnosticsOnly=false}:{status:LearningStatus;client:NasClient;onChanged:()=>Promise<void>;diagnosticsOnly?:boolean}){
  const [working,setWorking]=useState(false);
  const [error,setError]=useState("");
  const [confirm,setConfirm]=useState<number|null>(null);
  const [exporting,setExporting]=useState(false);
  const [exportNote,setExportNote]=useState("");
  const [exportError,setExportError]=useState("");
  const [prepared,setPrepared]=useState<ReturnType<typeof prepareMemoryDiagnostics>|null>(null);
  const [exportPath,setExportPath]=useState("");
  async function exportDiagnostics(){
    if(exporting)return;setExporting(true);setExportError("");setExportNote("");setPrepared(null);setExportPath("");
    try{const data=prepareMemoryDiagnostics(await client.memoryDiagnostics());setPrepared(data);setExportNote("Collection completed. Tap Save JSON to open the file picker.");}catch(e){setExportError("Collection failed: "+(e instanceof Error?e.message:String(e)));}finally{setExporting(false);}
  }
  function savePrepared(){
    if(!prepared)return;setExportError("");
    try{const method=saveNasJsonText(prepared.filename,prepared.text);setExportPath(method);setExportNote(method==="native"?"Sent to Android. If no document picker appears, test the small file or open Mikan in your browser.":"Browser download requested. Check your downloads.");}catch(e){setExportError("Save failed: "+(e instanceof Error?e.message:String(e)));}
  }
  async function sharePrepared(){
    if(!prepared)return;setExportError("");
    try{const file=new File([prepared.text],prepared.filename,{type:"application/json"});if(!navigator.canShare?.({files:[file]}))throw Error("File sharing is not supported here. Use Save JSON in your browser.");await navigator.share({files:[file]});setExportNote("Share dialog completed.");}catch(e){setExportError("Share: "+(e instanceof Error?e.message:String(e)));}
  }
  function testSave(){
    setExportError("");
    try{const method=saveNasJson("mikan-nas-brain-save-test.json",{schema:"mikan-save-test",message:"No personal information"});setExportNote(method==="native"?"Small test sent to Android. Did the document picker appear?":"Small test download requested.");setExportPath(method);}catch(e){setExportError("Test save failed: "+(e instanceof Error?e.message:String(e)));}
  }
  async function act(work:()=>Promise<unknown>){
    if(working)return;setWorking(true);setError("");
    try{await work();await onChanged();setConfirm(null);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setWorking(false);}
  }
  const kind=(k:string)=>k==="fact"?"About you":k==="canon"?"About Mikan":"Interests";
  return <section className="memory-reviews" aria-label="NAS memory suggestions">
    {!diagnosticsOnly&&<div className="memory-review-heading"><strong>Memory suggestions ({status.reviews.length})</strong><button className="secondary-action" disabled={working} onClick={()=>void act(async()=>{})}><RotateCw size={13}/> Refresh</button></div>}
    <button type="button" className="secondary-action" disabled={exporting} onClick={()=>void exportDiagnostics()}><Download size={15}/> {exporting?"Collecting memory diagnostics…":"Prepare memory diagnostics"}</button>
    <p className="memory-explainer">{diagnosticsOnly?"Private export of both memory libraries, coverage, recent events and provider performance. Review before sharing. No automatic upload or full chat transcripts.":"Includes private SQLite memories, Hindsight bank contents and coverage, recent memory events and provider performance. No automatic upload; review before sharing. Full chat transcripts are excluded."}</p>
    {exportError&&<p className="memory-error" role="alert">{exportError}</p>}
    {prepared&&<div className="memory-item"><strong>Diagnostic file ready</strong><p>{prepared.bytes.toLocaleString()} bytes · server {prepared.commit.slice(0,7)} · {hasNativeJsonExport()?"Android bridge detected":"Browser download"}</p>
      <button type="button" className="secondary-action" onClick={savePrepared}><Download size={15}/> Save JSON</button>
      {typeof navigator.share==="function"&&<button type="button" className="secondary-action" onClick={()=>void sharePrepared()}>Share file</button>}
      <button type="button" className="secondary-action" onClick={()=>{setPrepared(null);setExportNote("");setExportPath("");setExportError("");}}>Discard prepared file</button>
    </div>}
    {exportNote&&<p className="memory-explainer" role="status">{exportNote}{exportPath?" ("+exportPath+")":""}</p>}
    <details className="memory-session-notes"><summary>Download troubleshooting</summary>
      <p className="memory-explainer">{diagnosticsOnly?"Prepare first, then tap Save JSON. Android cannot confirm whether its picker opened.":"Save JSON uses a separate tap after collection so browsers receive a fresh user gesture. The old Android bridge cannot confirm the picker opened."}</p>
      <button type="button" className="secondary-action" onClick={testSave}>Test small JSON download</button>
      <p className="memory-explainer">{diagnosticsOnly?"If the test fails, open Mikan in your browser and sign in. The link contains no access key or export.":"If the test fails, open this same Mikan address in your regular browser and sign in there. No export or access key is included in the link."}</p>
      <a href={window.location.origin+"/"} target="_blank" rel="noopener noreferrer">Open Mikan in browser</a>
    </details>
    {!diagnosticsOnly&&<><p className="memory-explainer">The model decides which durable memories to save, suggest for review or skip. Changes to established facts, interests or canon need your approval. Learning uses a separate cloud request for each privacy-eligible completed turn, only after at least 90 seconds of inactivity. Chat takes priority when it shares the extraction provider: interrupted memory jobs return to the queue. Evidence and permissions are validated before writing.</p>
    <label className="memory-explainer">Background extraction provider <select value={status.settings.extractionProvider??"active"} disabled={working} onChange={e=>void act(()=>client.saveLearning({...status.settings,extractionProvider:e.target.value==="groq"?"groq":"active"}))}><option value="active">Follow chat provider</option><option value="groq">Groq · GPT-OSS 20B (low reasoning)</option></select></label>
    <p className="memory-explainer">Groq uses your saved Groq API key and can finish background extraction while Arli replies. Groq runs at most one background request per minute, respecting cooldown. Repeated failures require manual retry; missing keys pause the queue. No automatic fallback to Arli. This does not change Hindsight’s own model or storage.</p>
    <label className="memory-explainer"><input type="checkbox" checked={status.settings.sessions??false} disabled={working} onChange={e=>void act(()=>client.saveLearning({...status.settings,sessions:e.target.checked}))}/> Automatically summarize past conversations using the background extraction provider</label>
    <p className="memory-explainer">Optional. Sends bounded, privacy-filtered user messages for evidence-backed session notes after six answered turns. Off by default; separate from permanent facts and character canon.</p>
    <p className="memory-explainer">Extraction queue: {status.queued} waiting or processing, {status.failed} requiring attention.
      {status.failed>0&&<button className="secondary-action" disabled={working} onClick={()=>void act(()=>client.retryLearning())}>Retry failed jobs</button>}
    </p>
    {error&&<p className="memory-error" role="alert">{error}</p>}
    {status.lastFailure&&<details className="memory-session-notes"><summary>Last extraction error · {status.lastFailure.provider} · {status.lastFailure.diagnostic?.kind??status.lastFailure.stage}</summary><p>{new Date(status.lastFailure.createdAt*1000).toLocaleString()} · {status.lastFailure.requestedModel}</p><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(status.lastFailure.diagnostic??{stage:status.lastFailure.stage,note:"Recorded before detailed diagnostics were installed"},null,2)}</pre></details>}
    {status.lastOutcome&&<details className="memory-session-notes"><summary>Last extraction: {status.lastOutcome.saved} saved, {status.lastOutcome.reviewQueued} suggested</summary>
      {status.lastOutcome.proposed!==undefined&&<p className="memory-explainer">Model proposed {status.lastOutcome.proposed}; {status.lastOutcome.validated??0} passed validation.</p>}
      {status.lastOutcome.entries.map((e,i)=><div key={i} className="memory-item"><small>{kind(e.kind)} · {e.status}</small><p>{e.description}</p><small>Evidence: “{e.evidence}”</small></div>)}
    </details>}
    {status.reviews.map(r=><article className="memory-item" key={r.id}>
      <small>{kind(r.kind)} · {r.kind==="canon"?"Mikan said":"You said"}: “{r.evidence}”</small>
      {r.current&&<p><strong>Currently saved:</strong> {r.current}</p>}
      <p><strong>Suggested:</strong> {r.description}</p>
      <div className="memory-actions">
        {r.targetId!==null&&confirm!==r.id?<button disabled={working} onClick={()=>setConfirm(r.id)}>Review replacement</button>:<button disabled={working} onClick={()=>void act(()=>client.resolveLearning(r.id,"accept"))}><Check size={13}/>{r.targetId!==null?"Confirm replacement":"Save suggestion"}</button>}
        {confirm===r.id&&<button onClick={()=>setConfirm(null)}>Cancel</button>}
        <button disabled={working} onClick={()=>void act(()=>client.resolveLearning(r.id,"dismiss"))}><X size={13}/> Dismiss</button>
      </div>
    </article>)}
    {!!status.history.length&&<details className="memory-session-notes"><summary>Approved corrections ({status.history.length})</summary>{status.history.map(h=><p key={h.id}><small>{kind(h.kind)}</small> {h.previous} → {h.replacement}</p>)}</details>}
    </>}
  </section>;
}
