import {BookOpen} from "lucide-react";
import type {NasInference} from "./nas-client";
import {retrievalSummary,sourceKind} from "./nas-retrieval";

export function NasRetrieval({inference,onOpenLink}:{inference?:NasInference;onOpenLink:(url:string)=>void}){
  const {labels,sources,details}=retrievalSummary(inference);
  if(!labels.length)return <div className="nas-retrieval-empty"><BookOpen size={13} aria-hidden="true"/>{inference?"No source retrieval recorded":"Source history unavailable"}</div>;
  return <details className="nas-retrieval">
    <summary><BookOpen size={14} aria-hidden="true"/><span>{labels.join(" · ")}</span></summary>
    <div className="nas-retrieval-details">
      <small>Retrieved evidence, not a guarantee that the reply is accurate.</small>
      {sources.map((source,index)=><div className="nas-retrieval-source" key={index}>
        <span>{sourceKind(source)}{source.priorTurn?" · earlier turn":""}{source.coverage?" · "+source.coverage:""}</span>
        {source.url?<button type="button" onClick={()=>onOpenLink(source.url)}>{source.title||source.url}</button>:<strong>{source.title}</strong>}
      </div>)}
      {details.map((detail,index)=><span key={index}>{detail}</span>)}
    </div>
  </details>;
}
