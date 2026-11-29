import type {ReactNode} from "react";
import {ChevronDown} from "lucide-react";
import "./nas-memory.css";

export function MemorySection({title,icon,description,children}:{title:string;icon?:ReactNode;description?:string;children:ReactNode}){
  return <section className="nas-mem-card"><header className="nas-mem-section-head">{icon&&<span className="nas-mem-icon">{icon}</span>}<div><h3>{title}</h3>{description&&<p>{description}</p>}</div></header>{children}</section>;
}
export function MemoryField({label,help,children}:{label:string;help?:string;children:ReactNode}){
  return <label className="nas-mem-field"><span>{label}</span>{children}{help&&<small>{help}</small>}</label>;
}
export function MemoryToggle({label,help,checked,disabled,onChange}:{label:string;help?:string;checked:boolean;disabled?:boolean;onChange:(checked:boolean)=>void}){
  return <label className="nas-mem-toggle"><span className="nas-mem-toggle-copy"><strong>{label}</strong>{help&&<small>{help}</small>}</span><span className="nas-mem-switch"><input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/><span aria-hidden="true"/></span></label>;
}
export function MemoryDisclosure({title,description,icon,children,id}:{title:string;description?:string;icon?:ReactNode;children:ReactNode;id?:string}){
  return <details id={id} className="nas-mem-disclosure"><summary>{icon&&<span className="nas-mem-icon">{icon}</span>}<span className="nas-mem-disclosure-label"><strong>{title}</strong>{description&&<small>{description}</small>}</span><ChevronDown className="nas-mem-chevron" size={17} aria-hidden="true"/></summary><div className="nas-mem-disclosure-body">{children}</div></details>;
}
export function MemoryMetric({label,value,tone}:{label:string;value:ReactNode;tone?:"good"|"warn"|"bad"}){
  return <div className="nas-mem-metric"><small>{label}</small><strong className={tone?"nas-mem-tone-"+tone:undefined}>{value}</strong></div>;
}
