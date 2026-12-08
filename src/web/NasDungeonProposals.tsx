import {useEffect,useState} from "react";
import {BookOpen,RefreshCw,Check,X} from "lucide-react";
import {MemorySection} from "./NasMemoryUI";
import type {NasClient,DungeonProposal,DungeonProposalStatus} from "./nas-client";

export function NasDungeonProposals({client,busy}:{client:NasClient;busy:boolean}){
  const [data,setData]=useState<DungeonProposalStatus|null>(null);
  const [error,setError]=useState("");
  const [working,setWorking]=useState(false);
  async function refresh(){setWorking(true);setError("");try{setData(await client.dungeonProposals());}catch(e){setError(e instanceof Error?e.message:"Could not load proposals");}finally{setWorking(false);}}
  useEffect(()=>{void refresh();},[client]);
  async function review(item:DungeonProposal,action:"approve"|"reject"){
    if(action==="approve"&&!window.confirm("Save this exact Markdown as a NEW private file in Approved Drafts? No existing note will be changed."))return;
    setWorking(true);setError("");
    try{setData(await client.reviewDungeonProposal(item,action));}catch(e){setError(e instanceof Error?e.message:"Could not review draft");}finally{setWorking(false);}
  }
  async function dismiss(id:string){setWorking(true);setError("");try{setData(await client.dismissDungeonProposal(id));}catch(e){setError(e instanceof Error?e.message:"Could not dismiss record");}finally{setWorking(false);}}
  return <div className="nas-mem-workspace nas-control-stack">
    <MemorySection title="Dungeon proposals" icon={<BookOpen size={18}/>} description="Review exact Markdown before it becomes a new private Obsidian note.">
      <p className="nas-mem-help">Ask Mikan in a Web research Off chat to draft a note and submit it for review. Nothing is written to the vault until you approve it here. Existing notes are never overwritten.</p>
      <button className="secondary-action" type="button" disabled={working} onClick={()=>void refresh()}><RefreshCw size={16}/> Refresh</button>
      {data&&!data.enabled&&<p>Private Dungeon proposals are not enabled on this installation.</p>}
      {data?.enabled&&<p className="nas-mem-help">{data.canPublish?"Approval saves to "+data.destination+".":"The dedicated Approved Drafts mount is not configured. Drafting and rejection work, but approval is disabled."} Approved drafts are private, not automatically indexed or synced.</p>}
      {error&&<p role="alert" className="settings-note">{error}</p>}
      {data?.enabled&&!data.items.length&&<p>No proposals yet.</p>}
    </MemorySection>
    {data?.items.map(item=><article key={item.id} className="nas-mem-card">
      <header><strong>{item.title}</strong> <small>{item.status} · {new Date(item.createdAt).toLocaleString()}</small></header>
      <p>{item.reason}</p><small>{item.filename}</small>
      <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:"28rem",overflow:"auto",fontSize:"0.85rem"}}>{item.markdown}</pre>
      {item.status==="pending"?<div className="nas-save-row">
        <button className="secondary-action" disabled={busy||working||!data.canPublish} onClick={()=>void review(item,"approve")}><Check size={16}/> Approve & save</button>
        <button className="secondary-action" disabled={busy||working} onClick={()=>void review(item,"reject")}><X size={16}/> Reject</button>
      </div>:<button className="secondary-action" disabled={busy||working} onClick={()=>void dismiss(item.id)}>Dismiss record (keeps saved file)</button>}
    </article>)}
  </div>;
}
