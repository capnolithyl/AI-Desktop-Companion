import {useEffect,useRef,useState} from "react";
import type {NasClient,NasMessage,NasStatus,PrivateSearchApproval,ReasoningEffort} from "./nas-client";
import {saveNasJson} from "./nas-json-export";
import {pack,parsePack,runQueue,starters,obsidianBaseline,type Scenario,type ConversationMode} from "./brain-prompts";
import "./brain-lab.css";

const storageKey="mikan.brain-prompts.v2";
type Diagnostic={memoryMode?:string;dungeon?:{files:{path:string;bytes:number}[]};memoryAttempts:{source:string;eligible?:boolean;blocked:boolean;tool?:string;role?:string;validationFailed?:boolean}[];captureError?:boolean};
function captureSummary(data?:Diagnostic){
  if(!data)return "No diagnostics";
  if(data.captureError)return "Memory check failed";
  const attempts=data.memoryAttempts.filter(a=>a.source==="model"||a.eligible);
  return attempts.map(a=>a.source==="model"?
    a.tool+(a.validationFailed?" (rejected)":" (discarded)"):"Automatic "+a.role+" capture blocked").join(", ")||"No eligible writes";
}
type Step={test:string;chat:string;prompt:string;answer?:NasMessage;diagnostics?:Diagnostic;error?:string};
type Run={version:2;started:string;status:string;conversationMode:ConversationMode;reasoningEffort:ReasoningEffort|null;privateSearchEnabled:boolean;elapsedMs?:number;steps:Step[]};
function load(){
  try{return parsePack(localStorage.getItem(storageKey)??JSON.stringify(pack(starters)));}
  catch{return starters;}
}
export function NasBrainLab({client,models,busy}:{client:NasClient;models:NasStatus;busy:boolean}){
  const [tests,setTests]=useState(load);
  const [selected,select]=useState<string[]>([]);
  const [editor,edit]=useState<string|null>(null);
  const [notice,tell]=useState("");
  const [live,show]=useState("");
  const [running,setRunning]=useState(false);
  const [report,setReport]=useState<Run|null>(null);
  const [approval,ask]=useState<PrivateSearchApproval|null>(null);
  const [allowSearch,allow]=useState(false);
  const [sharedChat,setSharedChat]=useState(false);
  const [reasoning,setReasoning]=useState<ReasoningEffort|"current">("current");
  const reasoningOptions=models.reasoningOptions??[];
  const selectedReasoning=reasoning!=="current"&&reasoningOptions.includes(reasoning)?reasoning:"current";
  const currentReasoning=models.reasoningEffort??null;
  const file=useRef<HTMLInputElement>(null);
  const stop=useRef(false),active=useRef("");
  const fail=(error:unknown)=>tell(String(error));
  useEffect(()=>()=>{stop.current=true;if(active.current)void client.stopChat(active.current).catch(()=>{});},[client]);
  function save(){
    try{
      const next=parsePack(editor??"");
      localStorage.setItem(storageKey,JSON.stringify(pack(next)));
      setTests(next);select([]);edit(null);tell("Library saved on this device.");
    }catch(error){fail(error);}
  }
  function download(name:string,data:unknown){
    try{saveNasJson("mikan-nas-brain-"+name+"-"+Date.now()+".json",data);tell("JSON export requested.");}
    catch(error){fail(error);}
  }
  function halt(){
    stop.current=true;
    if(active.current)void client.stopChat(active.current).catch(fail);
  }
  async function run(queue:Scenario[]){
    if(running||busy||!queue.length)return;
    const startedAt=performance.now();
    const result:Run={version:2,started:new Date().toISOString(),status:"running",conversationMode:sharedChat?"shared":"isolated",reasoningEffort:selectedReasoning==="current"?(currentReasoning&&reasoningOptions.includes(currentReasoning)?currentReasoning:null):selectedReasoning,privateSearchEnabled:allowSearch&&!!models.privateSearchAvailable,steps:[]};
    stop.current=false;setRunning(true);tell("");setReport({...result,steps:[]});
    let created=false;
    try{
      await runQueue(queue,()=>stop.current,async()=>{
        const chat=await client.createLabChat();created=true;return chat.id;
      },async(chat,test,index,last)=>{
        const prompt=test.turns[index];
        const step:Step={test:test.name,chat,prompt};
        result.steps.push(step);
        const label=test.name+" · "+(index+1)+"/"+test.turns.length+" — ";
        let text="";
        show(label+"Waiting for Mikan…");
        try{
          const messageId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
          const answer=await client.chat(chat,prompt,delta=>show(label+(text+=delta)),
            {messageId,expectedLastMessageId:last,privateSearch:result.privateSearchEnabled,...(result.reasoningEffort!==null?{labReasoningEffort:result.reasoningEffort}:{})},
            preview=>show(label+(text=preview)),undefined,ask,{
              started:id=>{active.current=id;if(stop.current)halt();},
              report:value=>{step.diagnostics=value as Diagnostic;}
            });
          step.answer=answer;
          if(queue===obsidianBaseline&&step.diagnostics&&step.diagnostics.memoryMode!=="obsidian")
            throw Error("Memory mode changed. Restart the baseline in Obsidian only mode.");
          if(!step.diagnostics)throw Error("Missing diagnostic event. Check the Beholder version.");
          return answer.id;
        }catch(error){step.error=String(error);throw error;}
        finally{active.current="";ask(null);setReport({...result,steps:[...result.steps]});}
      },result.conversationMode);
      result.status=stop.current?"Stopped":"Complete";
    }catch(error){result.status=stop.current?"Stopped":"Failed";fail(error);}
    finally{
      result.elapsedMs=Math.round(performance.now()-startedAt);
      if(created)await client.closeLabChat().catch(fail);
      allow(false);
      setReport({...result});setRunning(false);show("");
    }
  }
  const timings=report?.steps.flatMap(s=>s.answer?.inference?.timing?[s.answer.inference.timing]:[])??[];
  const engineCalls=timings.flatMap(t=>t.inference??[]).filter(t=>typeof t.inputTokens==="number"&&typeof t.cachedInputTokens==="number");
  const input=engineCalls.reduce((sum,t)=>sum+(t.inputTokens??0),0),cached=engineCalls.reduce((sum,t)=>sum+(t.cachedInputTokens??0),0);
  const reasoningCalls=timings.flatMap(t=>t.inference??[]).filter(t=>typeof t.reasoningTokens==="number");
  const reasoningTokens=reasoningCalls.reduce((sum,t)=>sum+(t.reasoningTokens??0),0);
  return <div className="nas-mem-workspace nas-control-stack lab-two">
    <section>
      <h2>Brain Lab 2.0</h2>
      <small>{models.provider} · {models.model}</small>
      <p>{sharedChat?"All tests run in one new temporary chat, in order.":"Each test starts a fresh chat. Follow-ups run in order."} {models.memoryEngine==="obsidian"?"Obsidian only · Foundations and approved Markdown.":"Live memory settings apply."} Write attempts are recorded and discarded.</p>
      <label className="lab-mode"><input type="checkbox" checked={sharedChat} disabled={running} onChange={e=>setSharedChat(e.target.checked)}/> Run all tests in the same conversation</label>
      <label className="lab-mode">Reasoning
        <select value={selectedReasoning} disabled={running||!reasoningOptions.length} onChange={e=>setReasoning(e.target.value as ReasoningEffort|"current")}>
          <option value="current">{reasoningOptions.length?`Current setting (${currentReasoning??"provider default"})`:"Not supported"}</option>
          {reasoningOptions.map(level=><option key={level} value={level}>{level==="none"?"Off":level==="xhigh"?"Extra high":level.charAt(0).toUpperCase()+level.slice(1)}</option>)}
        </select>
      </label>
      <div className="lab-actions">
        {models.memoryEngine==="obsidian"&&<>
          <button disabled={busy||running} onClick={()=>void run(obsidianBaseline)}>Run Obsidian baseline ({obsidianBaseline.length})</button>
          <button onClick={()=>download("obsidian",pack(obsidianBaseline))}>Export baseline</button>
        </>}
        <button disabled={running} onClick={()=>edit(JSON.stringify(pack(tests),null,2))}>Edit library</button>
        <button disabled={running} onClick={()=>file.current?.click()}>Import JSON</button>
        <input hidden ref={file} type="file" accept=".json,application/json" onChange={async e=>{
          const input=e.currentTarget,f=input.files?.[0];input.value="";
          if(f)try{const next=parsePack(await f.text());edit(JSON.stringify(pack(next),null,2));tell("Review the prompts before replacing your library.");}catch(error){fail(error);}
        }}/>
        <button onClick={()=>download("library",pack(tests))}>Export library</button>
      </div>
      {editor!==null&&<><textarea aria-label="Prompt library JSON" rows={12} value={editor} onChange={e=>edit(e.target.value)}/>
        <div className="lab-actions"><button onClick={save}>Replace library</button><button onClick={()=>edit(null)}>Cancel</button>
        <button onClick={()=>edit(JSON.stringify(pack(starters),null,2))}>Load defaults</button></div></>}
      {notice&&<p role="status">{notice}</p>}
    </section>
    {editor===null&&<section>
      {models.privateSearchAvailable&&<label><input type="checkbox" checked={allowSearch} disabled={running} onChange={e=>allow(e.target.checked)}/> Allow private search requests for this run. Each query needs approval.</label>}
      <div className="lab-actions">
        <button disabled={running} onClick={()=>select(selected.length===tests.length?[]:tests.map(t=>t.name))}>{selected.length===tests.length?"Clear selection":"Select all"}</button>
        {running?<button onClick={halt}>Stop</button>:<button disabled={busy||!selected.length} onClick={()=>void run(tests.filter(t=>selected.includes(t.name)))}>Run selected ({selected.length})</button>}
      </div>
      {approval&&<div role="group"><p>Send “{approval.query}” to {approval.destination}?</p>
        {[true,false].map(ok=><button key={String(ok)} onClick={()=>void client.decidePrivateSearch(approval,ok).then(()=>ask(null)).catch(fail)}>{ok?"Approve":"Deny"}</button>)}</div>}
      {running&&<p aria-live="polite">{live}</p>}
      {tests.map(t=><div className="lab-row" key={t.name}>
        <input type="checkbox" aria-label={t.name} disabled={running} checked={selected.includes(t.name)} onChange={e=>select(e.target.checked?[...selected,t.name]:selected.filter(n=>n!==t.name))}/>
        <details><summary>{t.name} · {t.turns.length}</summary><ol>{t.turns.map((q,i)=><li key={i}>{q}</li>)}</ol></details>
        <button disabled={running||busy} onClick={()=>void run([t])}>Run</button>
      </div>)}
    </section>}
    {report&&<section><h3>{report.status} · {report.steps.length} turns</h3>
      <p>{report.conversationMode==="shared"?"Single conversation":"Separate conversations"} · {new Set(report.steps.map(s=>s.chat)).size} chats · {timings.length} timed replies · {(timings.reduce((sum,t)=>sum+t.totalMs,0)/1000).toFixed(2)} s pipeline · {timings.reduce((sum,t)=>sum+t.modelCalls,0)} model calls{input>0?` · ${(100*cached/input).toFixed(1)}% input cached (reported calls)`:""}{report.elapsedMs!==undefined?` · ${(report.elapsedMs/1000).toFixed(2)} s elapsed`:""}</p>
      <p>Reasoning: {report.reasoningEffort??"provider default"}{reasoningCalls.length?` · ${reasoningTokens} reasoning tokens (reported calls)`:""} · Private search {report.privateSearchEnabled?"offered":"not offered"}</p>
      <p>Reports can contain private prompts, memories and tool results. Export before leaving this page or starting another run.</p>
      <button disabled={running} onClick={()=>download("report",report)}>Export report</button>
      {report.steps.map((s,i)=><details key={i}><summary>{s.test} · {captureSummary(s.diagnostics)}</summary><strong>{s.prompt}</strong>
        {s.diagnostics?.dungeon&&<p>{s.diagnostics.dungeon.files.map(f=>f.path+" ("+f.bytes+" bytes)").join(" · ")||"No notes returned"}</p>}
        {s.answer?.inference?.timing&&<p>{s.diagnostics?.memoryMode} · {s.answer.inference.timing.totalMs} ms total · {s.answer.inference.timing.modelCalls} model calls · {s.answer.inference.timing.stages.filter(t=>t.stage==="dungeon-files").map(t=>"Markdown "+t.elapsedMs+" ms"+(t.success?"":" (failed)")).join(", ")||"No Markdown read"}</p>}
        {s.answer?.inference?.timing?.contextCompaction&&(()=>{const c=s.answer.inference.timing.contextCompaction;return <p>Checkpoint: {c.status} · {c.coveredMessages} messages covered · {c.calls} compaction calls · estimated dialogue tokens {c.estimatedBeforeTokens.toLocaleString()} → {c.estimatedAfterTokens.toLocaleString()} · {c.omittedMessages} intervening messages outside verbatim history</p>;})()}
        {s.answer?.inference?.timing?.promptBudget&&(()=>{const p=s.answer.inference.timing.promptBudget;const first=s.answer.inference.timing.inference?.find(c=>c.stage==="agent");return <p>First prompt: {first?.inputTokens?.toLocaleString()??"unknown"} reported tokens · system {p.systemChars.toLocaleString()} chars (profile {p.profilePromptChars.toLocaleString()}, Foundations {p.foundationChars.toLocaleString()}, Dungeon directory {p.directoryChars.toLocaleString()}, runtime {p.runtimeChars.toLocaleString()}, checkpoint {p.checkpointChars.toLocaleString()}) · verbatim history {p.historyChars.toLocaleString()} chars · tool schema {p.toolSchemaChars.toLocaleString()} chars</p>;})()}
        <p>{s.answer?.content??s.error}</p>
        <button disabled={running} onClick={()=>download("turn",{...report,steps:[s]})}>Export turn</button></details>)}
    </section>}
  </div>;
}
