import {createHmac} from "node:crypto";

export const briefingToken=key=>createHmac("sha256",key).update("mikan-briefing-remark-v1").digest("hex");
const HOURS=4*3600000, MAX_AGE=24*3600000;
const routes=[
 {provider:"nvidia",model:"nvidia/nemotron-3-ultra-550b-a55b",url:"https://integrate.api.nvidia.com/v1/chat/completions",limit:192,extra:{chat_template_kwargs:{enable_thinking:false,force_nonempty_content:true}}},
 {provider:"groq",model:"openai/gpt-oss-20b",url:"https://api.groq.com/openai/v1/chat/completions",limit:512,extra:{reasoning_effort:"low",include_reasoning:false}},
 {provider:"openrouter",model:"openrouter/free",url:"https://openrouter.ai/api/v1/chat/completions",limit:256,extra:{provider:{max_price:{prompt:0,completion:0},data_collection:"deny"}}}
];
export function freeProviders(value="openrouter"){
 const enabled=new Set(value.split(",").map(s=>s.trim()).filter(Boolean));
 if([...enabled].some(p=>!routes.some(r=>r.provider===p)))throw Error("Invalid MIKAN_BRIEFING_FREE_PROVIDERS");
 return routes.filter(r=>enabled.has(r.provider));
}
export function contextFor(value){
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const enums={period:["morning","afternoon","evening","night"],tasks:["none","open","due","overdue"],calendar:["unknown","none","remaining"]};
 if(Object.keys(value).length!==3||Object.keys(enums).some(k=>!enums[k].includes(value[k])))return null;
 return Object.fromEntries(Object.keys(enums).map(k=>[k,value[k]]));
}
export function cleanRemark(value){
 if(typeof value!=="string")return null;
 const s=value.trim().replace(/\s+/g," ");
 if(s.length<12||Array.from(s).length>180||/[\p{C}<>#\[\]{}*]/u.test(s)||/https?:|www\.|^(?:assistant|mikan|remark):/i.test(s)||!/[.!?♡♥]$/.test(s))return null;
 return s;
}
async function boundedJson(response){
 const reader=response.body?.getReader();
 if(!reader)throw Error("missing response");
 let size=0;const chunks=[];
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768)throw Error("oversize");chunks.push(Buffer.from(value));}
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
 }finally{await reader.cancel().catch(()=>{});}
}
export function createBriefing({db,models,enabled=freeProviders(),canRun=()=>true,secretCheck=()=>false,fetchImpl=fetch,now=Date.now}){
 db.exec("CREATE TABLE IF NOT EXISTS nas_briefing_remark (id INTEGER PRIMARY KEY CHECK(id=1),attempted_at INTEGER NOT NULL DEFAULT 0,generated_at INTEGER NOT NULL DEFAULT 0,provider TEXT,remark TEXT)");
 db.prepare("INSERT OR IGNORE INTO nas_briefing_remark(id) VALUES(1)").run();
 const get=()=>db.prepare("SELECT * FROM nas_briefing_remark WHERE id=1").get();
 let pending=null,controller=null,closed=false;
 function view(){
  const r=get(),age=now()-r.generated_at,valid=!!r.remark&&age>=0&&age<MAX_AGE;
  return {schema:1,enabled:enabled.length>0,refreshing:!!pending,remark:valid?r.remark:null,provider:valid?r.provider:null,generatedAt:valid?r.generated_at:null,stale:valid&&age>=HOURS,nextAttemptAt:r.attempted_at? r.attempted_at+HOURS:0};
 }
 async function run(context,signal){
  for(const route of enabled){
   if(signal.aborted||!canRun())return;
   let config;
   try{config=models.briefingConfig(route.provider,route.model);if(!models.available(route.provider,3))continue;}catch{continue;}
   const startedAt=now();let usage=null,failed=true;
   try{
    models.reserve(route.provider);
    const timeout=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
    const response=await fetchImpl(route.url,{method:"POST",redirect:"error",signal:timeout,
     headers:{Authorization:"Bearer "+config.key,"Content-Type":"application/json",Accept:"application/json"},
     body:JSON.stringify({model:route.model,stream:false,temperature:.7,...(route.provider==="groq"?{max_completion_tokens:route.limit}:{max_tokens:route.limit}),...route.extra,messages:[
      {role:"system",content:"You are Mikan, a cozy, playful catgirl desktop companion. Write only one short encouraging remark (12-25 words, maximum 170 characters) for the owner's briefing. Use the workload signals only to guide tone. Do not assert any new facts, repeat counts, claim actions, give medical advice, mention providers, use markdown, or invent calendar/email details. Finish with punctuation."},
      {role:"user",content:JSON.stringify(context)}]})});
    if(!response.ok){if(response.status===429)models.cooldown(route.provider);await response.body?.cancel();continue;}
    const data=await boundedJson(response),choice=data.choices?.[0];
    usage={inputTokens:data.usage?.prompt_tokens,outputTokens:data.usage?.completion_tokens,reasoningTokens:data.usage?.completion_tokens_details?.reasoning_tokens};
    const text=choice?.finish_reason==="stop"?cleanRemark(choice.message?.content):null;
    if(!text||secretCheck(text)||signal.aborted||closed)continue;
    db.prepare("UPDATE nas_briefing_remark SET generated_at=?,provider=?,remark=? WHERE id=1").run(now(),route.provider,text);
    failed=false;return;
   }catch{/* No raw provider errors, no retries on this route. */}
   finally{if(!closed)try{models.recordUsage({provider:route.provider,model:route.model,source:"briefing",startedAt,usage,failed,streamed:false,kind:"briefing"});}catch{}}
  }
 }
 function request(raw){
  const context=contextFor(raw);
  if(!context)throw Object.assign(Error("Only bounded briefing workload signals are accepted"),{status:400});
  const t=now(),r=get();
  if(!closed&&!pending&&enabled.length&&canRun()&&(!r.attempted_at||t-r.attempted_at>=HOURS)){
   // Persist admission before any outbound call; survives restart and concurrent clients.
   db.prepare("UPDATE nas_briefing_remark SET attempted_at=? WHERE id=1").run(t);
   controller=new AbortController();
   pending=Promise.resolve().then(()=>run(context,controller.signal)).catch(()=>{}).finally(()=>{pending=null;controller=null;});
  }
  return view();
 }
 return {view,request,close(){closed=true;controller?.abort();}};
}
