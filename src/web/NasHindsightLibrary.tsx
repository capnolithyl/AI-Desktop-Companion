import {useEffect,useState} from "react";
import {Brain,Search,RotateCw,ChevronLeft,ChevronRight,Settings2,FlaskConical,Download,BookOpen,ChevronDown} from "lucide-react";
import type {NasClient,HindsightMemory,HindsightLibraryPage,HindsightLibraryFilters,LearningStatus} from "./nas-client";
import {NasMemoryAuditor} from "./NasMemoryAuditor";
import {NasLearningReviews} from "./NasLearningReviews";
import {MemoryDisclosure,MemoryField} from "./NasMemoryUI";

type Scope="owner"|"character";
const kind=(m:HindsightMemory)=>m.fact_type??m.type??"unknown";
const date=(v?:string|null)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString():null;
const PAGE_SIZE=25;
const kindLabel=(m:HindsightMemory)=>(({world:"World fact",experience:"Experience",observation:"Observation"} as Record<string,string>)[kind(m)]??kind(m));
const shortDate=(v?:string|null)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleDateString(undefined,{month:"short",day:"numeric",year:"numeric"}):null;

export function NasHindsightLibrary({client,backend,learning,onChanged,onSettings}:{client:NasClient;backend:"legacy"|"local";learning:LearningStatus|null;onChanged:()=>Promise<void>;onSettings:()=>void}){
  const [scope,setScope]=useState<Scope>("owner");
  const [type,setType]=useState("");
  const [input,setInput]=useState("");
  const [query,setQuery]=useState("");
  const [offset,setOffset]=useState(0);
  const [revision,setRevision]=useState(0);
  const [page,setPage]=useState<HindsightLibraryPage|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [curate,setCurate]=useState(false);
  const [selected,setSelected]=useState<HindsightMemory|null>(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [edit,setEdit]=useState<string|null>(null);
  const [working,setWorking]=useState(false);
  const [confirm,setConfirm]=useState<"invalidate"|"restore"|null>(null);
  const [notice,setNotice]=useState("");
  const [recallQuery,setRecallQuery]=useState("");
  const [recallResults,setRecallResults]=useState<{items:HindsightMemory[];diagnostics:{bank:string;status:string;count:number;elapsedMs:number}[]}|null>(null);
  const [recalling,setRecalling]=useState(false);
  const filters:HindsightLibraryFilters={backend,scope,offset,limit:PAGE_SIZE,q:query,type};
  const refresh=()=>setRevision(v=>v+1);

  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setPage(null);setError("");setSelected(null);setEdit(null);setConfirm(null);
    void client.hindsightLibrary({backend,scope,offset,limit:PAGE_SIZE,q:query,type},controller.signal).then(data=>{if(!controller.signal.aborted)setPage(data);}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[client,backend,scope,offset,query,type,revision]);
  useEffect(()=>{
    let live=true;setCurate(false);
    void client.hindsightCuration({backend,scope}).then(c=>{if(live)setCurate(c.curate);}).catch(()=>{});
    return()=>{live=false;};
  },[client,backend,scope]);
  function selectScope(value:Scope){setScope(value);setOffset(0);setRecallResults(null);setNotice("");}
  async function show(m:HindsightMemory){
    setDetailLoading(true);setError("");setEdit(null);setConfirm(null);
    try{const result=await client.hindsightMemory(filters,m.id);setSelected(result.item);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setDetailLoading(false);}
  }
  async function change(action:"edit"|"invalidate"|"restore"){
    if(!selected||working)return;
    setWorking(true);setError("");setNotice("");
    try{await client.hindsightCurate(filters,selected.id,action,action==="edit"?edit??undefined:undefined);setNotice(action==="edit"?"Memory corrected. Hindsight may rebuild derived observations in the background.":action==="invalidate"?"Memory retired from recall; its audit record remains.":"Memory restored.");setSelected(null);setEdit(null);setConfirm(null);refresh();}
    catch(e){setError(e instanceof Error?e.message:String(e));}finally{setWorking(false);}
  }
  async function recall(){
    if(recalling||!recallQuery.trim())return;
    setRecalling(true);setRecallResults(null);setError("");
    try{setRecallResults(await client.hindsightRecall({backend,scope},recallQuery.trim()));}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setRecalling(false);}
  }
  const locked=working||detailLoading||recalling;
  return <section className="drawer settings-inner-panel nas-mem-workspace nas-mem-library" aria-label="Hindsight memory library">
    <header className="drawer-header"><div className="drawer-title"><strong>Hindsight memory library</strong><span>{backend==="local"?"Local retrieval on Beholder":"Original cloud retrieval"} · Active engine</span></div><button type="button" className="secondary-action" disabled={locked||loading} onClick={refresh}><RotateCw size={14}/> Refresh</button></header>
    <nav className="memory-tabs" aria-label="Hindsight memory banks"><button type="button" disabled={locked} className={scope==="owner"?"active":""} onClick={()=>selectScope("owner")}>About you</button><button type="button" disabled={locked} className={scope==="character"?"active":""} onClick={()=>selectScope("character")}>About Mikan</button></nav>
    <div className="memory-body nas-mem-library-body">
      <div className="nas-mem-library-intro"><div><small>{scope==="owner"?"Owner bank":"Character bank"}</small><h3>{scope==="owner"?"What Mikan remembers":"Who Mikan is"}</h3></div><button type="button" className="secondary-action" onClick={onSettings}><Settings2 size={16}/> Settings</button></div>
      {learning&&<button type="button" className="nas-mem-utility-link" onClick={()=>{const panel=document.getElementById("nas-memory-diagnostics");if(panel instanceof HTMLDetailsElement){panel.open=true;panel.scrollIntoView({block:"start"});panel.querySelector("summary")?.focus({preventScroll:true});}}}><Download size={14}/> Diagnostics &amp; export</button>}
      <NasMemoryAuditor key={backend} client={client} backend={backend} onChanged={refresh} onInspect={(bank,text)=>{selectScope(bank.endsWith("character")?"character":"owner");setType("");setInput(text.slice(0,160));setQuery(text.slice(0,160));setOffset(0);refresh();document.getElementById("nas-memory-search")?.scrollIntoView({block:"start"});}}/>
      <form id="nas-memory-search" className="nas-mem-search" onSubmit={e=>{e.preventDefault();setQuery(input.trim());setOffset(0);refresh();}}>
        <MemoryField label="Search stored text"><input aria-label="Search memories" maxLength={400} value={input} onChange={e=>setInput(e.target.value)} placeholder="Find a memory…"/></MemoryField>
        <div className="nas-mem-search-controls"><MemoryField label="Memory type"><select disabled={locked} value={type} onChange={e=>{setType(e.target.value);setOffset(0);}}><option value="">All types</option><option value="world">World facts</option><option value="experience">Experiences</option><option value="observation">Observations</option></select></MemoryField>
        <button type="submit" className="save-button" disabled={locked||loading}><Search size={16}/> Search</button>
        {query&&<button type="button" disabled={locked} className="secondary-action" onClick={()=>{setInput("");setQuery("");setOffset(0);}}>Clear</button>}</div>
      </form>
      <MemoryDisclosure title="Test semantic recall" description="See what she retrieves without chatting" icon={<FlaskConical size={17}/>} >
        <p className="nas-mem-help">Same bounded recall as chat, in the selected bank. No message or memory is saved.</p>
        <form className="nas-mem-recall-form" onSubmit={e=>{e.preventDefault();void recall();}}><input aria-label="Recall query" maxLength={400} value={recallQuery} onChange={e=>setRecallQuery(e.target.value)} placeholder="What should she remember?"/><button type="submit" className="secondary-action" disabled={locked||!recallQuery.trim()}>{recalling?"Recalling…":"Test recall"}</button></form>
        {recallResults&&<><p>{recallResults.diagnostics.map(d=>d.status+" · "+d.count+" memories · "+d.elapsedMs+" ms").join(" / ")}</p>{recallResults.items.map(m=><article key={m.id} className="memory-item"><small>{kind(m)}</small><p>{m.text}</p></article>)}</>}
      </MemoryDisclosure>
      {error&&<p className="memory-error" role="alert">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      {loading?<p role="status">Loading memories…</p>:page&&<>
        <div className="nas-mem-results"><strong>{page.total===null?"Memories":page.total.toLocaleString()+" memories"}</strong><small>Showing {page.items.length?offset+1:0}–{offset+page.items.length}</small></div>
        {!page.items.length&&<div className="nas-mem-empty"><BookOpen size={24}/><strong>No matching memories</strong><small>Try a different search or memory type.</small></div>}
        {page.items.map(m=><article className="memory-item nas-mem-record" key={m.id}><div className="nas-mem-record-meta"><span className="nas-mem-kind">{kindLabel(m)}{m.state==="invalidated"?" · retired":""}</span>{shortDate(m.mentioned_at)&&<small title={date(m.mentioned_at)??undefined}>Mentioned {shortDate(m.mentioned_at)}</small>}</div><p className="nas-mem-record-text">{m.text}</p>
          <button type="button" className="nas-mem-detail-button" disabled={locked} aria-expanded={selected?.id===m.id} onClick={()=>{if(selected?.id===m.id){setSelected(null);setEdit(null);setConfirm(null);}else void show(m);}}>{selected?.id===m.id?"Hide details":"View details"} <ChevronDown size={15}/></button>
          {selected?.id===m.id&&<div className="memory-session-notes nas-mem-record-detail">
            <p><strong>Memory ID</strong> {selected.id}</p>
            {selected.document_id&&<p><strong>Source document</strong> {selected.document_id}</p>}
            {selected.context&&<p><strong>Context:</strong> {selected.context}</p>}
            {(selected.occurred_start||selected.occurred_end)&&<p>Event: {[date(selected.occurred_start),date(selected.occurred_end)].filter(Boolean).join(" to ")}</p>}
            {date(selected.created_at)&&<p>Created: {date(selected.created_at)}</p>}
            {selected.tags?.length? <p>Tags: {selected.tags.join(", ")}</p>:null}
            {selected.metadata&&<details><summary>Source metadata</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify(selected.metadata,null,2)}</pre></details>}
            {[...(selected.source_fact_ids??[]),...(selected.source_memory_ids??[])].map((id,i)=><button key={id+":"+i} type="button" className="secondary-action" disabled={locked} onClick={()=>void client.hindsightMemory(filters,id).then(result=>setNotice("Source: "+result.item.text)).catch(e=>setError(String(e)))}>Inspect source {id.slice(0,8)}</button>)}
            {curate&&["world","experience"].includes(kind(selected))?<>
              {edit!==null?<><textarea aria-label="Correct memory" value={edit} maxLength={4000} onChange={e=>setEdit(e.target.value)}/><button type="button" disabled={locked||!edit.trim()} className="save-button" onClick={()=>void change("edit")}>Save correction</button><button type="button" onClick={()=>setEdit(null)}>Cancel</button></>:<button type="button" className="secondary-action" disabled={locked} onClick={()=>setEdit(selected.text)}>Edit memory</button>}
              {confirm?<><p>{confirm==="invalidate"?"Retire this memory from recall? Its audit record remains.":"Restore this memory to recall?"}</p><button type="button" disabled={locked} onClick={()=>void change(confirm)}>Confirm {confirm==="invalidate"?"retire":"restore"}</button><button type="button" onClick={()=>setConfirm(null)}>Cancel</button></>:<button type="button" className="secondary-action" disabled={locked} onClick={()=>setConfirm(selected.state==="invalidated"?"restore":"invalidate")}>{selected.state==="invalidated"?"Restore":"Retire memory"}</button>}
            </>:<p className="memory-explainer">{kind(selected)==="observation"?"Observations are derived; correct the underlying source facts.":"This Hindsight version has not advertised native curation."}</p>}
            <button type="button" className="secondary-action" disabled={locked} onClick={()=>{setSelected(null);setEdit(null);setConfirm(null);}}>Close details</button>
          </div>}
        </article>)}
        <div className="memory-actions nas-mem-pagination"><button type="button" disabled={locked||offset===0} onClick={()=>setOffset(v=>Math.max(0,v-PAGE_SIZE))}><ChevronLeft size={14}/> Previous</button><button type="button" disabled={locked||(page.total===null?page.items.length<PAGE_SIZE:offset+page.items.length>=page.total)} onClick={()=>setOffset(v=>v+PAGE_SIZE)}>Next <ChevronRight size={14}/></button></div>
      </>}

      {learning&&<MemoryDisclosure id="nas-memory-diagnostics" title="Memory diagnostics" description="Private export & download troubleshooting" icon={<Download size={17}/>}><p className="nas-mem-help">Capture permissions are in memory engine settings. Legacy extraction is paused.</p><NasLearningReviews status={learning} client={client} onChanged={onChanged} diagnosticsOnly/></MemoryDisclosure>}
      <p className="nas-mem-library-footnote"><Brain size={15}/> SQLite Legacy is preserved but inactive. Hindsight memories and original chat transcripts are separate.</p>
    </div>
  </section>;
}
