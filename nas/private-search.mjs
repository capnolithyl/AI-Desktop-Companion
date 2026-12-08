// A single, ephemeral, owner-approved public search in a private turn.
// No conversation, memories, tool transcript, or credentials reach the transport.
import {randomUUID,createHash} from "node:crypto";
const digest=value=>createHash("sha256").update(value,"utf8").digest("hex");
export function createPrivateSearchGate({search,validate,secretCheck,onPending,signal,ttlMs=90000,now=Date.now}){
  let used=false,closed=false,pending=null;
  const settle=decision=>{
    if(!pending)return false;
    const p=pending;pending=null;clearTimeout(p.timer);
    p.resolve(decision);
    try{onPending(null);}catch{/* A disconnected client cannot authorize anything new. */}
    return true;
  };
  const close=()=>{closed=true;settle("cancelled");signal?.removeEventListener("abort",close);};
  signal?.addEventListener("abort",close,{once:true});
  async function request(raw){
    if(closed||signal?.aborted||used)return {status:"unavailable"};
    // Consume even an invalid/denied request: no repeated approval prompts.
    used=true;
    if(typeof raw!=="string"||raw.length>300||/[\p{Cc}\p{Cf}]/u.test(raw)||secretCheck(raw))return {status:"rejected"};
    const decision=validate(raw);
    const query=decision?.search?decision.query:null;
    if(typeof query!=="string"||!query.trim()||query.length>300||/[\p{Cc}\p{Cf}]/u.test(query)||secretCheck(query))return {status:"rejected"};
    const approval=Object.freeze({id:randomUUID(),digest:digest(query),query,expiresAt:now()+ttlMs,destination:"SearXNG and its configured public search engines"});
    const consent=await new Promise(resolve=>{
      pending={approval,resolve,timer:setTimeout(()=>settle("expired"),ttlMs)};
      try{onPending(approval);}catch{close();}
    });
    if(consent!=="approved")return {status:consent};
    if(closed||signal?.aborted||secretCheck(query))return {status:"cancelled"};
    try{
      // Execute exactly the displayed string, no additional context or parameters.
      const results=await search(query,false);
      if(closed||signal?.aborted)return {status:"cancelled"};
      return {status:"completed",results:Array.isArray(results)?results.slice(0,8):[]};
    }catch{return {status:"failed"};}
  }
  function decide(body){
    if(closed||signal?.aborted||!pending||!body||body.id!==pending.approval.id||body.digest!==pending.approval.digest||typeof body.approve!=="boolean")return false;
    if(now()>=pending.approval.expiresAt){settle("expired");return false;}
    return settle(body.approve?"approved":"denied");
  }
  return {request,decide,close};
}
