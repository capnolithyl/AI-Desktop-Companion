import {useEffect,useState} from "react";
import {Check,Copy,RefreshCw,Activity,Download} from "lucide-react";
import {MemoryToggle,MemoryMetric,MemoryDisclosure} from "./NasMemoryUI";
import type {NasClient,NasModels,PerformanceReport,PerformanceGroup,TimingDistribution} from "./nas-client";
import {saveNasJson} from "./nas-json-export";
import {formatPerformanceSummary,copyPerformanceText} from "./nas-performance-export";
const seconds=(ms:number|null|undefined)=>ms==null?"—":(ms/1000).toFixed(2)+"s";
const key=(g:PerformanceGroup)=>JSON.stringify([g.provider,g.model]);
const providerNames:Record<string,string>={arli:"Arli AI",nvidia:"NVIDIA",groq:"Groq",cerebras:"Cerebras",gemini:"Gemini",openrouter:"OpenRouter",custom:"Custom API"};
const modelName=(id:string)=>(id.split("/").at(-1)??id).replaceAll("-"," ");
function DistributionRow({name,d}:{name:string;d:TimingDistribution}){
 return <tr><th scope="row">{name}</th><td>{d.count}</td><td>{seconds(d.mean)}</td><td>{seconds(d.p50)}</td><td>{seconds(d.p95)}</td><td>{seconds(d.min)}</td><td>{seconds(d.max)}</td></tr>;
}
export function NasPerformance({models,client,onChanged,busy}:{models:NasModels;client:NasClient;onChanged:(models:NasModels)=>void;busy:boolean}){
 const [days,setDays]=useState<1|7|30>(7),[data,setData]=useState<PerformanceReport|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[revision,setRevision]=useState(0);
 const [choice,setChoice]=useState(""),[metric,setMetric]=useState("Turn / chat"),[copied,setCopied]=useState<"all"|"model"|null>(null),[copyError,setCopyError]=useState(""),[exportNotice,setExportNotice]=useState(""),[manualCopy,setManualCopy]=useState(""),[saving,setSaving]=useState(false),[saveError,setSaveError]=useState("");
 useEffect(()=>{let live=true;setLoading(true);setError("");client.performance(days).then(next=>{if(live)setData(next);}).catch(e=>{if(live)setError(e instanceof Error?e.message:String(e));}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[client,days,revision]);
 const groups=data?.groups??[],selected=groups.find(g=>key(g)===choice)??groups.find(g=>g.provider===models.provider&&g.model===models.model)??groups[0];
 const metricKeys=Object.keys(selected?.metrics??{}),currentMetric=metricKeys.includes(metric)?metric:metricKeys.find(k=>k==="Turn / chat")??metricKeys[0];
 async function copy(group?:PerformanceGroup){if(!data)return;const summary=formatPerformanceSummary(data,group);setCopyError("");setManualCopy("");setExportNotice("");try{await copyPerformanceText(summary);setCopied(group?"model":"all");}catch{setCopyError("Automatic copy failed. Select the text below, or download the full JSON.");setManualCopy(summary);}}
 function download(){if(!data)return;setCopyError("");setExportNotice("");try{const result=saveNasJson("mikan-nas-brain-performance-"+new Date(data.observedAt).toISOString().slice(0,10)+"-"+data.days+"d.json",data);setExportNotice(result==="native"?"Choose where to save the full report.":"Full JSON download requested.");}catch(e){setCopyError(e instanceof Error?e.message:String(e));}}
 useEffect(()=>{if(!copied)return;const t=window.setTimeout(()=>setCopied(null),2500);return()=>window.clearTimeout(t);},[copied]);
 async function toggle(value:boolean){setSaving(true);setSaveError("");try{onChanged(await client.saveModels({provider:models.provider,nativeStreaming:value}));}catch(e){setSaveError(e instanceof Error?e.message:String(e));}finally{setSaving(false);}}
 const trend=selected?.daily.filter(d=>currentMetric&&d.metrics[currentMetric])??[];
 const max=Math.max(1,...trend.map(d=>d.metrics[currentMetric!].mean??0));
 return <div className="nas-performance nas-mem-workspace nas-control-stack">
  <div className="control-page-note"><Activity size={20}/> Compare real Beholder response times, not advertised provider speed.</div>
  <section className="control-form-section">
    <strong>Native reply streaming</strong>
    <MemoryToggle label="Stream replies" help="Show native-agent text as it arrives." checked={models.nativeStreaming!==false} disabled={busy||saving} onChange={value=>void toggle(value)}/>
    <small>Applies to new chats and Brain Lab turns using NVIDIA, Groq, Cerebras or Arli. Disable for a model with incompatible streamed tools. No automatic retry or change of model.</small>
    {saveError&&<p role="alert">{saveError}</p>}
  </section>
  <section className="control-form-section">
    <div className="nas-performance-heading"><strong>Performance history</strong><button type="button" className="secondary-action" disabled={loading} onClick={()=>setRevision(n=>n+1)}><RefreshCw size={15}/> Refresh</button><button type="button" className="secondary-action" disabled={!data||loading} onClick={()=>void copy()}>{copied==="all"?<Check size={15}/>:<Copy size={15}/>} {copied==="all"?"Copied!":"Copy summary"}</button><button type="button" className="secondary-action" disabled={!data||loading} onClick={download}><Download size={15}/> Download JSON</button></div>
    <small>Copy summary contains key metrics for every model. Download JSON preserves every measurement and is recommended for sharing long reports from your phone.</small>
    <div className="nas-performance-windows" role="group" aria-label="Performance time range">{([1,7,30] as const).map(d=><button key={d} type="button" aria-pressed={days===d} onClick={()=>setDays(d)}>{d===1?"24 hours":d+" days"}</button>)}</div>
    {loading&&<small>Loading performance measurements…</small>}{error&&<p role="alert">{error}{data?" Showing last available report.":""}</p>}{copyError&&<p role="alert">{copyError}</p>}{exportNotice&&<p role="status">{exportNotice}</p>}{manualCopy&&<label className="setting-field">Manual copy<textarea aria-label="Performance summary to copy" readOnly rows={8} value={manualCopy} onFocus={e=>e.currentTarget.select()}/></label>}
    {data&&<><small>Last {data.days===1?"24 hours":data.days+" days"} · {data.coverage.calls} API attempts · {data.coverage.chatTraces} chat traces · {data.coverage.brainLabTraces} Brain Lab traces · {new Date(data.observedAt).toLocaleString()}</small>
    {data.truncated&&<small>Report sample limit reached. Showing newest measurements in each source.</small>}
    {!groups.length?<p>No performance data for this period yet.</p>:<>
     <div className="nas-performance-mobile-models">{groups.map(g=><button type="button" key={key(g)} className="nas-mem-card nas-performance-model-card" aria-pressed={!!selected&&key(g)===key(selected)} onClick={()=>setChoice(key(g))}><span className="nas-performance-card-title"><strong>{modelName(g.model)}</strong><small>{providerNames[g.provider]??g.provider} · {g.model}</small></span><span className="nas-performance-card-stats"><span><small>Chat mean</small><strong>{seconds(g.metrics["Turn / chat"]?.mean)}</strong></span><span><small>First text</small><strong>{seconds(g.metrics["First visible text / chat"]?.mean)}</strong></span><span><small>Chat p95</small><strong>{seconds(g.metrics["Turn / chat"]?.p95)}</strong></span><span><small>Calls / failed</small><strong>{g.calls} / {g.failedCalls}</strong></span></span><small>{selected&&key(g)===key(selected)?"Selected for details below":"Tap to inspect"}</small></button>)}</div>
     <div className="nas-performance-scroll nas-performance-desktop-table"><table><thead><tr><th>Model</th><th>Calls</th><th>Chat mean</th><th>First text</th><th>Chat p95</th><th>Failed calls</th></tr></thead><tbody>{groups.map(g=><tr key={key(g)} className={selected&&key(g)===key(selected)?"nas-performance-selected":""}><th scope="row"><button type="button" className="nas-performance-model" onClick={()=>setChoice(key(g))}><strong>{modelName(g.model)}</strong><small>{providerNames[g.provider]??g.provider} · {g.model}</small></button></th><td>{g.calls}</td><td>{seconds(g.metrics["Turn / chat"]?.mean)}</td><td>{seconds(g.metrics["First visible text / chat"]?.mean)}</td><td>{seconds(g.metrics["Turn / chat"]?.p95)}</td><td>{g.failedCalls}</td></tr>)}</tbody></table></div>
    </>}
    </>}
  </section>
  {selected&&<section className="control-form-section">
   <strong>{modelName(selected.model)} · {providerNames[selected.provider]??selected.provider}</strong><small>{selected.model}{selected.actualModels.length?" · Reported: "+selected.actualModels.join(", "):""}</small>
   <small>{selected.turns} turns · {selected.failedTurns} failed turns · {selected.calls} API attempts</small>
   <button type="button" className="secondary-action" disabled={loading} onClick={()=>void copy(selected)}>{copied==="model"?<Check size={15}/>:<Copy size={15}/>} {copied==="model"?"Copied!":"Copy model details"}</button>
   <label className="setting-field">Daily trend<select value={currentMetric??""} onChange={e=>setMetric(e.target.value)}>{metricKeys.map(k=><option key={k}>{k}</option>)}</select></label>
   <div className="nas-performance-trend">{trend.map(day=>{const d=day.metrics[currentMetric!];return <div key={day.date}><span>{day.date}</span><div className="nas-performance-bar"><i style={{width:(d.mean??0)/max*100+"%"}}/></div><strong>{seconds(d.mean)}</strong><small>{d.count} samples</small></div>;})}</div>
   <small>Daily mean duration · UTC dates · days without samples omitted</small>
   <div className="nas-performance-mobile-metrics">{Object.entries(selected.metrics).map(([name,d])=><MemoryDisclosure key={name} title={name} description={seconds(d.mean)+" mean · "+d.count+" samples"}><div className="nas-mem-grid"><MemoryMetric label="P50" value={seconds(d.p50)}/><MemoryMetric label="P95" value={seconds(d.p95)}/><MemoryMetric label="Min" value={seconds(d.min)}/><MemoryMetric label="Max" value={seconds(d.max)}/></div></MemoryDisclosure>)}</div><div className="nas-performance-scroll nas-performance-desktop-table"><table><thead><tr><th>Measurement</th><th>N</th><th>Mean</th><th>P50</th><th>P95</th><th>Min</th><th>Max</th></tr></thead><tbody>{Object.entries(selected.metrics).map(([name,d])=><DistributionRow key={name} name={name} d={d}/>)}</tbody></table></div>
  </section>}
  {data&&<details className="service-panel"><summary>What is measured?</summary>{data.notes.map((note,i)=><p key={i}>{note}</p>)}</details>}
 </div>;
}
