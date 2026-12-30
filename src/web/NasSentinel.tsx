import {useEffect,useState} from "react";
import {AlertTriangle,Check,X} from "lucide-react";
import type {NasClient,SentinelStatus} from "./nas-client";
const DISMISSED="mikan-sentinel-dismissed-event";
function dismissed(){try{return localStorage.getItem(DISMISSED);}catch{return null;}}
export function NasSentinel({client,toastBusy}:{client:NasClient;toastBusy:boolean}){
  const [status,setStatus]=useState<SentinelStatus|null>(null);
  const [seen,setSeen]=useState<string|null>(dismissed);
  const [connected,setConnected]=useState(false);
  useEffect(()=>{
    let closed=false,running=false;
    setStatus(null);setConnected(false);
    const poll=async()=>{
      if(closed||running)return;running=true;
      try{const next=await client.sentinel();if(!closed){setStatus(next);setConnected(true);}}
      catch{if(!closed)setConnected(false);}
      finally{running=false;}
    };
    void poll();const timer=window.setInterval(()=>void poll(),15000);
    const resume=()=>{if(document.visibilityState==="visible"){setSeen(dismissed());void poll();}};
    const sync=(e:StorageEvent)=>{if(e.key===DISMISSED)setSeen(e.newValue);};
    window.addEventListener("storage",sync);document.addEventListener("visibilitychange",resume);
    return()=>{closed=true;window.clearInterval(timer);window.removeEventListener("storage",sync);document.removeEventListener("visibilitychange",resume);};
  },[client]);
  const event=status?.event;
  if(!status?.enabled||!event||seen===event.id||toastBusy)return null;
  const r=event.report;
  const warning=event.kind==="degraded",fresh=connected&&status.fresh;
  const message=warning
    ? `Sentinel: confirmed reduced GPU PCIe link (${r.speed} GT/s ×${r.width}; expected ${r.expected_speed} GT/s ×${r.expected_width}).`
    : `Sentinel: GPU PCIe link recovered to ${r.speed} GT/s ×${r.width} under load.`;
  function dismiss(){try{localStorage.setItem(DISMISSED,event!.id);}catch{/* Session-only dismissal. */}setSeen(event!.id);}
  return <div className={"workspace-memory-toast detailed nas-memory-toast"+(warning?" warning":"")} role="status" aria-live="polite">
    {warning?<AlertTriangle size={17}/>:<Check size={17}/>}
    <span>{message} {fresh?"":"Latest telemetry is stale or unavailable; this is a historical observation. "}Observed {new Date(event.time*1000).toLocaleString()}.</span>
    <button type="button" aria-label="Dismiss Sentinel notice" onClick={dismiss}><X size={15}/></button>
  </div>;
}
