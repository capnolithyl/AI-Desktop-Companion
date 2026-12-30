import {useEffect,useState,useRef} from "react";
import {Cpu,Square,Download,GitPullRequest} from "lucide-react";
import type {NasClient,CodingJob,CodingJobSummary,CodingStatus} from "./nas-client";
import {MemorySection} from "./NasMemoryUI";

const phases:Record<string,string>={starting:"Starting workspace",thinking:"Thinking",command:"Running command",saving:"Saving source",cleanup:"Cleaning up",done:"Finished"};
const labels:Record<string,string>={running:"Working",review:"Ready for review",incomplete:"Incomplete",budget:"Budget reached",stopped:"Stopped",failed:"Failed",interrupted:"Interrupted"};
function projectGroups(jobs:CodingJobSummary[]){
  const groups=new Map<string,{id:string;name:string;jobs:CodingJobSummary[]}>();
  for(const job of jobs){
    let project=groups.get(job.projectId);
    if(!project){project={id:job.projectId,name:job.projectName,jobs:[]};groups.set(job.projectId,project);}
    project.jobs.push(job);
  }
  return [...groups.values()].map(project=>({...project,jobs:[...project.jobs].sort((a,b)=>b.createdAt-a.createdAt||a.id.localeCompare(b.id))})).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
function checkpointLabel(j:CodingJobSummary){
  const date=new Date(j.createdAt).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",second:"2-digit"});
  return date+" · "+(labels[j.state]??j.state)+" · "+j.fileCount+(j.fileCount===1?" file":" files");
}
function ProjectOptions({groups}:{groups:ReturnType<typeof projectGroups>}){
  return <>{groups.map(g=><option key={g.id} value={g.id}>{g.name} ({g.jobs.length})</option>)}</>;
}
export function NasCodingLab({client,busy}:{client:NasClient;busy:boolean}){
  const [status,setStatus]=useState<CodingStatus|null>(null),[selected,setSelected]=useState(""),[job,setJob]=useState<CodingJob|null>(null),[task,setTask]=useState(""),[resume,setResume]=useState(""),[error,setError]=useState(""),[pending,setPending]=useState(false),[reviewed,setReviewed]=useState(false),[steps,setSteps]=useState(""),[minutes,setMinutes]=useState(""),[clock,setClock]=useState(Date.now());
  const [projectName,setProjectName]=useState(""),[startProjectId,setStartProjectId]=useState(""),[moveTarget,setMoveTarget]=useState(""),[moveName,setMoveName]=useState("");
  const initializedBudget=useRef(false);
  useEffect(()=>{if(status&&!initializedBudget.current){initializedBudget.current=true;setSteps(String(status.limits.steps));setMinutes(String(status.limits.wallMs/60000));}},[status]);
  useEffect(()=>{const timer=window.setInterval(()=>setClock(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{setReviewed(false);setJob(null);setMoveTarget("");setMoveName("");},[selected]);
  useEffect(()=>{
    let closed=false,timer:number|undefined;const controller=new AbortController();
    async function poll(){
      try{
        const next=await client.codingStatus(AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]));
        if(closed)return;setStatus(next);
        const id=next.jobs.some(j=>j.id===selected)?selected:next.activeId||next.jobs[0]?.id||"";
        if(id!==selected){setSelected(id);return;}
        if(id){const detail=await client.codingJob(id,AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]));if(!closed)setJob(detail);}
        if(!closed)setError("");
      }catch{if(!closed)setError("Could not refresh Coding Lab.");}
      finally{if(!closed)timer=window.setTimeout(()=>void poll(),2000);}
    }
    void poll();return()=>{closed=true;controller.abort();window.clearTimeout(timer);};
  },[client,selected]);
  async function act(action:string,body:object){
    setPending(true);setError("");
    try{
      const result=await client.codingAction<{id?:string}>(action,body);
      if(action==="start"&&result.id){setSelected(result.id);setTask("");setResume("");setProjectName("");setStartProjectId("");}
      if(action==="delete"){setSelected("");setJob(null);if((body as {id?:string}).id===resume)setResume("");}
      if(action==="move"){setMoveTarget("");setMoveName("");}
      if(action==="publish")setReviewed(false);
      setStatus(await client.codingStatus());
      if(action!=="start"&&action!=="delete"&&selected)setJob(await client.codingJob(selected));
    }catch(e){setError(e instanceof Error?e.message:"Task action failed");}
    finally{setPending(false);}
  }
  const current=job?.id===selected?job:null;
  const active=status?.activeId;
  const activeJob=status?.jobs.find(j=>j.id===active);
  const groups=projectGroups(status?.jobs??[]);
  const selectedProject=groups.find(g=>g.jobs.some(j=>j.id===selected));
  const startProject=groups.find(g=>g.id===startProjectId);
  const resumeJobs=startProject?.jobs.filter(j=>j.fileCount>0&&j.id!==active)??[];
  const validProject=startProject?(!resume||resumeJobs.some(j=>j.id===resume)):!!projectName.trim();
  useEffect(()=>{
    if(status&&startProjectId&&!startProject){setStartProjectId("");setResume("");}
    else if(status&&resume&&!resumeJobs.some(j=>j.id===resume))setResume("");
  },[status,startProjectId,resume]);
  const validBudget=Number.isInteger(Number(steps))&&Number(steps)>=(status?.limits.minSteps??1)&&Number(steps)<=(status?.limits.maxSteps??120)&&Number.isInteger(Number(minutes))&&Number(minutes)>=(status?.limits.minMinutes??1)&&Number(minutes)<=(status?.limits.maxMinutes??30);
  const elapsed=activeJob?Math.max(0,Math.floor((clock-activeJob.createdAt)/1000)):0;
  const elapsedText=Math.floor(elapsed/60)+":"+String(elapsed%60).padStart(2,"0");
  function download(){
    if(!current)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download="mikan-experiment-"+current.id+".json";link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="nas-mem-workspace nas-control-stack nas-coding-lab">
    <MemorySection title="Coding Lab" icon={<Cpu size={18}/>} description="Give Mikan a task. She can explore Blood documentation, write source and run tests in a disposable offline workspace.">
      <p className="nas-mem-help">{status?.enabled?"Workstation configured · local Radiance only.":status?"Workstation worker is not configured. Contact the operator.":"Checking configuration…"}</p>
      {status&&<div className="nas-coding-budget">
        <label className="setting-field">Step budget<input type="number" min={status.limits.minSteps??1} max={status.limits.maxSteps??120} step={1} value={steps} onChange={e=>setSteps(e.target.value)} disabled={!!active||pending}/></label>
        <label className="setting-field">Time budget (minutes)<input type="number" min={status.limits.minMinutes??1} max={status.limits.maxMinutes??30} step={1} value={minutes} onChange={e=>setMinutes(e.target.value)} disabled={!!active||pending}/></label>
      </div>}
      {status&&!validBudget&&<small role="alert">Enter 1–120 steps and 1–30 whole minutes.</small>}
      {activeJob&&<div className="nas-coding-progress" role="status" aria-live="polite"><span className="nas-coding-pulse" aria-hidden="true"/><div><strong>Mikan is {activeJob.phase==="thinking"?"thinking":activeJob.phase==="saving"?"saving her work":"working"}…</strong><div>{phases[activeJob.phase??""]??"Working"} · Step {activeJob.steps} / {activeJob.stepLimit??status?.limits.steps} · {elapsedText} elapsed</div><small>{activeJob.fileCount} saved files · Last update {Math.max(0,Math.floor((clock-activeJob.updatedAt)/1000))}s ago</small></div></div>}
      {!!groups.length&&<label className="setting-field">Project<select value={startProject?.id??""} disabled={!!active||pending} onChange={e=>{setStartProjectId(e.target.value);setResume(groups.find(g=>g.id===e.target.value)?.jobs.find(j=>j.fileCount>0&&j.id!==active)?.id??"");}}><option value="">New project</option><ProjectOptions groups={groups}/></select></label>}
      {startProject?<label className="setting-field">Continue from checkpoint<select value={resume} disabled={!!active||pending} onChange={e=>setResume(e.target.value)}><option value="">Fresh workspace</option>{resumeJobs.map(j=><option key={j.id} value={j.id}>{checkpointLabel(j)}</option>)}</select></label>:<label className="setting-field">New project name<input maxLength={80} value={projectName} onChange={e=>setProjectName(e.target.value)} placeholder="e.g. Fibonacci calculator" disabled={!!active||pending}/></label>}
      <label className="setting-field">Task<textarea rows={4} maxLength={4000} value={task} onChange={e=>setTask(e.target.value)} placeholder="Build a small Blood utility and test it…"/></label>
      <div className="nas-mem-actions"><button className="secondary-action" disabled={!status?.enabled||!!active||busy||pending||!task.trim()||!validBudget||!validProject} onClick={()=>void act("start",{task,steps:Number(steps),wallMs:Number(minutes)*60000,...(startProject?{projectId:startProject.id,...(resume?{resumeId:resume}:{})}:{projectName:projectName.trim()})})}>Start experiment</button>{active&&<button className="secondary-action" disabled={pending} onClick={()=>void act("stop",{id:active})}><Square size={15}/> Stop active task</button>}</div>
      {!!active&&<p className="nas-mem-help">The coding task holds the local inference slot. Stop it to return to ordinary chat.</p>}
    </MemorySection>
    {!!groups.length&&<MemorySection title="Experiments">
      <label className="setting-field">Project<select value={selectedProject?.id??""} onChange={e=>setSelected(groups.find(g=>g.id===e.target.value)?.jobs[0]?.id??"")}><ProjectOptions groups={groups}/></select></label>
      {selectedProject&&<label className="setting-field">Checkpoint<select value={selected} onChange={e=>setSelected(e.target.value)}>{selectedProject.jobs.map(j=><option key={j.id} value={j.id}>{checkpointLabel(j)}</option>)}</select></label>}
    </MemorySection>}
    {current&&<MemorySection title={labels[current.state]??current.state} description={current.model+" · "+current.steps+" model steps"}>
      <strong>{current.projectName}</strong>
      <p className="nas-mem-help">Checkpoint · {new Date(current.createdAt).toLocaleString()}</p>
      <strong>{current.task}</strong>
      {current.snapshotNotice&&<p role="status" className="nas-mem-help">{current.snapshotNotice}</p>}
      {current.summary&&<p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{current.summary}</p>}
      <div className="nas-mem-actions">{!!current.files.length&&active!==current.id&&<button className="secondary-action" disabled={!!active||pending||busy} onClick={()=>{setStartProjectId(current.projectId);setResume(current.id);setTask(current.task);window.scrollTo({top:0,behavior:"smooth"});}}>Continue from saved source</button>}<button className="secondary-action" onClick={download}><Download size={15}/> Export task & source</button><button className="secondary-action" disabled={pending||active===current.id||current.publishState==="publishing"} onClick={()=>{if(window.confirm("Delete this saved experiment and its local source snapshot?"))void act("delete",{id:current.id});}}>Delete saved task</button></div>
      {active!==current.id&&current.publishState!=="publishing"&&<details><summary>Organize checkpoint</summary>
        <label className="setting-field">Move to project<select value={moveTarget} onChange={e=>{setMoveTarget(e.target.value);setMoveName("");}} disabled={pending}><option value="">Choose a project</option><option value="new">New named project</option><ProjectOptions groups={groups.filter(g=>g.id!==current.projectId)}/></select></label>
        {moveTarget==="new"&&<label className="setting-field">Project name<input maxLength={80} value={moveName} onChange={e=>setMoveName(e.target.value)} disabled={pending}/></label>}
        <button className="secondary-action" disabled={pending||!moveTarget||(moveTarget==="new"&&!moveName.trim())} onClick={()=>void act("move",{id:current.id,...(moveTarget==="new"?{projectName:moveName.trim()}:{projectId:moveTarget})})}>Move checkpoint</button>
      </details>}
      <details open><summary>Activity · {current.events.length}</summary><div className="nas-coding-events" role="log">{current.events.map((e,i)=><article key={i}><small>{new Date(e.at).toLocaleTimeString()} · {e.kind}{e.exitCode!==undefined?" · exit "+e.exitCode:""}</small><pre>{e.text}</pre></article>)}</div></details>
      {!!current.files.length&&<><strong>Exact saved source · {current.files.length} files</strong>{current.files.map(f=><details key={f.path}><summary>{f.path}</summary><pre className="nas-coding-source">{f.content}</pre></details>)}</>}
      {current.state==="review"&&status?.publishRepository&&current.publishState==="none"&&<><p className="nas-mem-help">Publish only these exact files to a new branch and draft PR in {status.publishRepository}. No merge or deployment.</p><label className="nas-thinking-select"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/> I reviewed the exact source and approve publishing it.</label><button className="secondary-action" disabled={!reviewed||pending||active===current.id} onClick={()=>void act("publish",{id:current.id,digest:current.digest,confirm:true})}><GitPullRequest size={15}/> Publish approved draft PR</button></>}
      {current.publishState==="uncertain"&&<p role="alert">Publication outcome uncertain. Inspect the experiment repository before retrying.</p>}
      {current.publication&&<p><a href={current.publication.url} target="_blank" rel="noreferrer">Open draft PR</a></p>}
      {current.state==="review"&&!status?.publishRepository&&<small>GitHub publishing is not configured. Source can still be exported.</small>}
    </MemorySection>}
    {error&&<p role="alert" className="settings-note">{error}</p>}
  </div>;
}
