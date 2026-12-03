import type {PerformanceReport,PerformanceGroup,TimingDistribution} from "./nas-client";
const coreMetrics=["Turn / chat","First visible text / chat","Call / chat","Headers / chat","First provider output / chat","Stage / chat / agent","Stage / chat / memory-yield","Stage / chat / hindsight-context","Stage / chat / hindsight-tool-recall","Stage / chat / sqlite-context","Call / memory","Call / brain-lab","Turn / brain-lab","Call / chat (failed)","Call / memory (failed)","Call / brain-lab (failed)","Turn / chat (failed)"];
const seconds=(v:number|null)=>v===null?"n/a":(v/1000).toFixed(2);
const row=(name:string,d:TimingDistribution)=>name+": "+d.count+" | "+[d.mean,d.p50,d.p95,d.min,d.max].map(seconds).join(" | ");
export function formatPerformanceSummary(report:PerformanceReport,selected?:PerformanceGroup):string{
 const lines=["Mikan performance · "+report.days+"d · "+new Date(report.observedAt).toISOString(),
  "Coverage: "+report.coverage.calls+" calls / "+report.coverage.chatTraces+" chat traces / "+report.coverage.brainLabTraces+" lab traces"+(report.truncated?" (sample limit reached)":""),
  "Units: seconds. Columns: N | mean | median | p95 | min | max. Missing metrics omitted.",
  selected?"Selected model; aggregate metrics only.":"All models; key aggregate metrics only. Full daily and stage data in JSON download."];
 for(const g of selected?[selected]:report.groups){
  lines.push("",g.provider+" / "+g.model,"Calls "+g.calls+" (failed "+g.failedCalls+"); turns "+g.turns+" (failed "+g.failedTurns+")");
  if(g.actualModels.length&&g.actualModels.some(m=>m!==g.model))lines.push("Actual: "+g.actualModels.join(", "));
  const names=selected?Object.keys(g.metrics).filter(k=>!k.includes(" / legacy")):coreMetrics;
  for(const name of names){const d=g.metrics[name];if(d)lines.push(row(name,d));}
 }
 lines.push("Call and turn populations differ; stages may overlap. Historical timing fields may be unavailable.");
 return lines.join("\n");
}
export async function copyPerformanceText(text:string){
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);return;}catch{/* Embedded browser may restrict clipboard. */}}
 const field=document.createElement("textarea");field.value=text;field.readOnly=true;
 Object.assign(field.style,{position:"fixed",left:"0",top:"0",opacity:"0",pointerEvents:"none"});
 const focused=document.activeElement;
 document.body.appendChild(field);
 try{field.select();field.setSelectionRange(0,field.value.length);if(!document.execCommand("copy"))throw Error("Could not copy text.");}
 finally{field.remove();if(focused instanceof HTMLElement)focused.focus({preventScroll:true});}
}
