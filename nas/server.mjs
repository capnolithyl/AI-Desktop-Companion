import {createVoiceProxy,voiceOptions,MAX_REFERENCE_BODY} from "./voice.mjs";
import {createMemoryAuditor} from "./memory-auditor.mjs";
import {eligibleTurn} from "./learning.mjs";
import {performanceReport} from "./performance.mjs";
import { createServer } from "node:http";
import { queryMusicCatalog } from "./music-library.mjs";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname, resolve, extname, sep } from "node:path";
import { timingSafeEqual,randomUUID } from "node:crypto";
import {createCodingSandbox,codingOptions} from "./coding-sandbox.mjs";
import {createSentinel} from "./sentinel.mjs";
import {createBeholderStats,statsToken} from "./beholder-stats.mjs";
import {createWorkshopTasks,workshopToken} from "./workshop-tasks.mjs";
import {createBriefing,briefingToken,freeProviders} from "./briefing-remark.mjs";
import { runningBuildInfo } from "./build-info.mjs";
import { updateControl } from "./update-control.mjs";
import { openStore } from "./storage.mjs";
import { exportCompanionProfile, importCompanionProfile } from "../src/companion-profile.ts";
import {replyFailureMessage, generateReply,failureDiagnostic } from "./providers.mjs";
import {providerSettings} from "./provider-settings.mjs";
import {executeNasTurn,turnTrace,currentProfile} from "./turn.mjs";
import {labSession,observeTurn} from "./brain-lab.mjs";
import {researchSettings,searchWeb,readWeb} from "./research.mjs";
import {createKnowledge} from "./knowledge.mjs";
import {createHindsight,createHindsightClient,createHindsightRouter} from "./hindsight.mjs";
import {createDungeonSearch} from "./dungeon.mjs";
import {createDungeonFileSearch,dungeonByteBudget} from "./dungeon-files.mjs";
import {createDungeonProposals} from "./dungeon-proposals.mjs";
import {containsCredential,redactCredentials} from "./companion-agent.mjs";
import {createFoundationLoader,foundationPlan,isFoundationChat,foundationOwnerCaptureAllowed} from "./foundation.mjs";
import {createPrivateSearchGate} from "./private-search.mjs";
import {validateAgentQuery} from "./agent-research.mjs";
import {privateIdentityFacts} from "./companion-agent.mjs";

const ROOT=dirname(fileURLToPath(import.meta.url));
const BUILD=runningBuildInfo();

function safeEqual(a,b) {
  if (typeof a!=="string" || typeof b!=="string") return false;
  const aa=Buffer.from(a), bb=Buffer.from(b);
  return aa.length===bb.length && timingSafeEqual(aa,bb);
}
function json(res,status,value) {
  res.writeHead(status,{"Content-Type":"application/json; charset=utf-8",
    "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});
  res.end(JSON.stringify(value));
}
async function readJson(req,max=8192) {
  let size=0, chunks=[];
  for await (const part of req) {
    size+=part.length;
    if (size>max) {const error=new Error("Request body too large");error.status=413;throw error;}
    chunks.push(part);
  }
  try {return JSON.parse(Buffer.concat(chunks).toString("utf8")||"{}");}
  catch {const error=new Error("Invalid JSON request");error.status=400;throw error;}
}
// Iki fetches embedded PNG data URLs during texture decoding. Keep external network origins blocked.
function serveFile(res,filename,type) {
  const headers={"Content-Type":type,"X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"no-referrer","Cache-Control":"no-store",
    "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"};
  res.writeHead(200,headers);
  res.end(readFileSync(filename));
}
const WEB_ROOT=join(ROOT,"web-dist");
const TYPES={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".png":"image/png",".webp":"image/webp",".jpg":"image/jpeg",".svg":"image/svg+xml",".iki":"application/json",".json":"application/json",".woff2":"font/woff2",".ico":"image/x-icon"};
function workspaceFile(path) {
  let relative;
  try {relative=decodeURIComponent(path.slice("/workspace/".length));} catch {return null;}
  const filename=resolve(WEB_ROOT,relative||"index.html");
  if(!filename.startsWith(WEB_ROOT+sep) || !TYPES[extname(filename)] || !existsSync(filename))return null;
  return {filename,type:TYPES[extname(filename)]};
}
function sse(res,kind,value) {
  if (!res.destroyed) res.write("event: "+kind+"\ndata: "+JSON.stringify(value)+"\n\n");
}
export function makeServer({store,config,key,musicCatalogFile="/data/music-library/catalog.json",promptFile="",maintenanceFile="/data/.mikan-update-maintenance",updates=updateControl(),models=providerSettings({initial:config,db:store.db}),generate=generateReply,research=researchSettings(store.db,{defaultEngine:"legacy"}),search=searchWeb,read=readWeb,knowledge=createKnowledge({db:store.db,read}),memoryIdleMs=90000,memoryPollMs=15000,hindsight=createHindsight({db:store.db}),dungeonSearch,foundationLoader,dungeonFiles,dungeonProposals,foundationOwnerCapture=false,briefingProviders=[],briefingFetch=fetch,workshopOptions,sentinelTokenFile=null,codingConfig={},voiceConfig={}}) {
  if (typeof key!=="string" || key.length<32) throw new Error("MIKAN_REMOTE_KEY must be at least 32 characters");
  const voice=createVoiceProxy(voiceConfig);
  let busy=false,lastInteractionAt=Date.now(),activeWrites=0,memoryTask=null,memoryAbort=null,memoryProvider=null,activeChat=null;
  const maintenance=()=>existsSync(maintenanceFile);
  const foregroundUnavailable=()=>busy||knowledge.isRunning()||!!hindsight.isSwitching?.();
  const unavailable=()=>foregroundUnavailable()||store.learning.isRunning()||!!memoryTask||hindsight.isWorking()||auditor.isRunning();
  const interruptMemory=async(signal,foregroundProvider)=>{
    const task=memoryTask;if(!task)return;
    // Different provider accounts do not compete for Arli’s generation slot.
    if(memoryProvider&&foregroundProvider&&memoryProvider!==foregroundProvider)return;
    memoryAbort?.abort();
    if(!signal){await task;return;}
    signal.throwIfAborted();
    let listener;
    try{await Promise.race([task,new Promise((_,reject)=>{listener=()=>reject(signal.reason);signal.addEventListener("abort",listener,{once:true});})]);}
    finally{signal.removeEventListener("abort",listener);}
  };
  // A reversible overlay. Never switch underlying engines or clear pending jobs.
  store.db.exec("CREATE TABLE IF NOT EXISTS nas_obsidian_only(id INTEGER PRIMARY KEY CHECK(id=1))");
  let obsidianOnly=!!store.db.prepare("SELECT id FROM nas_obsidian_only WHERE id=1").get();
  const obsidianAvailable=!!(foundationLoader&&dungeonFiles&&models.inferenceProviderLock==="custom");
  const memoryMode=()=>obsidianOnly?"obsidian":hindsight.config().mode;
  const memorySettings=()=>({...hindsight.status(),obsidianOnly,obsidianAvailable});
  const operations=()=>({memoryEngine:memoryMode(),hindsightBackend:hindsight.backend?.()??"legacy",busy:foregroundUnavailable(),memoryBusy:store.learning.isRunning()||!!memoryTask,activeChat:activeChat?{id:activeChat.id,conversationId:activeChat.conversationId,messageId:activeChat.messageId,stopping:activeChat.controller.signal.aborted}:null});
  const requestModel=async(args,source="chat")=>{
    if(models.inferenceProviderLock&&args.config.provider!==models.inferenceProviderLock)throw Object.assign(Error("NAS inference is locked to "+(models.inferenceProviderLock==="custom"?"local inference":"Arli")),{status:409});
    if(models.inferenceProviderLock==="custom"){
      const pinned=models.active();
      if(!args.config.localInference||args.config.baseUrl!==pinned.baseUrl||args.config.model!==pinned.model||args.config.key!==pinned.key||args.config.localEngine!==pinned.localEngine)throw Object.assign(Error("Local inference must use the host-pinned endpoint"),{status:409});
    }
    const timeoutMs=args.config.localInference&&args.config.localEngine==="radiance"?300000:120000;
    const progressTimeouts=source==="chat"&&args.config.provider==="arli"?{firstOutputMs:(args.config.arliFirstOutputSeconds??90)*1000,idleMs:(args.config.arliStreamIdleSeconds??60)*1000}:undefined;
    const startedAt=Date.now();let usage=null,failed=true,headersMs=null,firstOutputMs=null,actualModel=null,streamed=null,responseMetadata=null;
    try{
      const result=await generate({...args,timeoutMs,progressTimeouts,system:redactCredentials(args.system),history:args.history.map(m=>({...m,content:typeof m.content==="string"?redactCredentials(m.content):m.content,...(m.tool_calls?{tool_calls:m.tool_calls.map(c=>({...c,function:{...c.function,arguments:redactCredentials(c.function.arguments)}}))}:{})})),onUsage:value=>{usage=value;args.onUsage?.(value);},onModel:value=>{actualModel=value;args.onModel?.(value);},onFirstOutput:()=>{firstOutputMs??=Date.now()-startedAt;},onTransport:value=>{streamed=value;},onResponse:response=>{headersMs??=Date.now()-startedAt;responseMetadata=response;models.observe(args.config.provider,response);}});
      failed=false;return result;
    }catch(error){
      if(!args.signal?.aborted&&error?.name==="TimeoutError")error=Object.assign(Error("Provider request timed out"),{code:"request-timeout"});
      if(error?.upstreamStatus===429){models.cooldown(args.config.provider);error.quota=models.quota(args.config.provider);}if(source==="memory"){
      const d=failureDiagnostic(error,{elapsedMs:Date.now()-startedAt,timeoutMs,headersMs,firstOutputMs,signal:args.signal});
      if(responseMetadata?.headers)d.quotaHeaders=responseMetadata.headers;
      error.memoryDiagnostic=d;
    }throw error;}
    finally{
      try{models.recordUsage({provider:args.config.provider,model:args.config.model,source,startedAt,usage,failed,headersMs,firstOutputMs,actualModel,kind:args.metricStage??(args.agentTools?"agent":args.structuredTool?"structured":"generation"),streamed});}
      catch{console.error("Could not record provider token usage");}
    }
  };
  const coding=createCodingSandbox({db:store.db,...codingConfig,requestModel:(args,source)=>{if(!models.available(args.config.provider))throw Error("Inference budget unavailable");models.reserve(args.config.provider);return requestModel(args,source);}});
  const auditSecretCheck=value=>{
    if(containsCredential(value)||value.includes(key))return true;
    if(config?.key&&value.includes(config.key))return true;
    for(const provider of models.view().providers??[]){if(!provider.configured)continue;try{const secret=models.configFor(provider.provider,provider.model).key;if(typeof secret==="string"&&secret.length>=12&&value.includes(secret))return true;}catch{}}
    return false;
  };
  const auditor=createMemoryAuditor({db:store.db,hindsight,secretCheck:auditSecretCheck,providerLock:models.inferenceProviderLock});
  const lab=labSession(store);
  const ownerStore=store;
  const sentinel=createSentinel({db:store.db,tokenFile:sentinelTokenFile});
  const beholderStats=createBeholderStats(),beholderToken=statsToken(key);
  const briefing=createBriefing({db:store.db,models,enabled:briefingProviders,fetchImpl:briefingFetch,canRun:()=>!maintenance()&&!unavailable()&&activeWrites===0,secretCheck:auditSecretCheck}),remarkToken=briefingToken(key);
  const workshopTasks=createWorkshopTasks(workshopOptions), workshopKey=workshopToken(key);
  const server=createServer(async(req,res)=>{
    let writing=false;
    try {
      const path=new URL(req.url||"/","http://localhost").pathname;
      if (req.method==="GET" && (path==="/"||path==="/workspace") && existsSync(join(WEB_ROOT,"index.html"))) {
        res.writeHead(302,{Location:"/workspace/","Cache-Control":"no-store"});return res.end();
      }
      if(req.method==="GET" && path.startsWith("/workspace/")) {
        const asset=workspaceFile(path);
        return asset?serveFile(res,asset.filename,asset.type):json(res,404,{error:"Workspace asset not found"});
      }
      if (req.method==="GET" && (path==="/"||path==="/legacy")) return serveFile(res,join(ROOT,"public/index.html"),"text/html; charset=utf-8");
      if (req.method==="GET" && path==="/app.js") return serveFile(res,join(ROOT,"public/app.js"),"text/javascript; charset=utf-8");
      if (req.method==="GET" && path==="/style.css") return serveFile(res,join(ROOT,"public/style.css"),"text/css; charset=utf-8");
      if (req.method==="GET" && path==="/avatar.webp") return serveFile(res,join(ROOT,"assets/mikan-chat-avatar.webp"),"image/webp");
      if (req.method==="GET" && path==="/api/health") return json(res,200,{ok:true,service:"mikan-nas",maintenance:maintenance(),idle:!unavailable()&&activeWrites===0});
      if(req.method==="GET" && (path==="/atlas"||path==="/atlas/")) return serveFile(res,join(ROOT,"public/atlas/index.html"),TYPES[".html"]);
      if(req.method==="GET" && path==="/atlas/app.js") return serveFile(res,join(ROOT,"public/atlas/app.js"),TYPES[".js"]);
      if(req.method==="GET" && path==="/atlas/style.css") return serveFile(res,join(ROOT,"public/atlas/style.css"),TYPES[".css"]);
      if(path==="/v1/reports"){
        if(!sentinel.authorized(req.headers.authorization))return json(res,401,{error:"Sentinel authorization required"});
        if(req.method!=="POST")return json(res,405,{error:"Sentinel reports are write-only"});
        if(maintenance())return json(res,503,{error:"Mikan is installing an update. Retry shortly."});
        writing=true;activeWrites++;
        const report=await readJson(req,4096);
        if(maintenance()||!sentinel.authorized(req.headers.authorization))return json(res,503,{error:"Retry shortly"});
        const outcome=sentinel.ingest(report);
        return json(res,outcome,{ok:outcome===201});
      }
      if(path==="/api/workshop/note"){
        if(!safeEqual(req.headers.authorization?.replace(/^Bearer /i,""),workshopKey))return json(res,401,{error:"Workshop authorization required"});
        if(req.method!=="GET")return json(res,405,{error:"Workshop notes are read-only"});
        const id=new URL(req.url,"http://localhost").searchParams.get("id");
        const markdown=await workshopTasks.note(id);
        return markdown===null?json(res,404,{error:"Note not found"}):json(res,200,{markdown});
      }
      if(path==="/api/workshop/tasks"){
        if(!safeEqual(req.headers.authorization?.replace(/^Bearer /i,""),workshopKey))return json(res,401,{error:"Workshop authorization required"});
        if(req.method!=="GET")return json(res,405,{error:"Workshop tasks are read-only"});
        return json(res,200,await workshopTasks());
      }
      if(path==="/api/briefing/remark"){
        if(!safeEqual(req.headers.authorization?.replace(/^Bearer /i,""),remarkToken))return json(res,401,{error:"Briefing authorization required"});
        if(req.method==="GET")return json(res,200,briefing.view());
        if(req.method==="POST")return json(res,200,briefing.request(await readJson(req,512)));
        return json(res,405,{error:"Unsupported briefing operation"});
      }
      if(req.method==="GET"&&path==="/api/beholder/stats"){
        if(!safeEqual(req.headers.authorization?.replace(/^Bearer /i,""),beholderToken))return json(res,401,{error:"Beholder stats authorization required"});
        const metrics=await beholderStats(), hs=hindsight.status();
        return json(res,200,{...metrics,services:{mikan:maintenance()?"maintenance":unavailable()?"busy":"ready",hindsight:{mode:hs.mode,lastProbe:hs.lastProbe??null,busy:!!hs.busy,queued:hs.queued??null}},build:BUILD.version});
      }
      if (!safeEqual(req.headers.authorization?.replace(/^Bearer /i,""),key))
        return json(res,401,{error:"Enter your Mikan NAS access key"});
      if(path==="/api/voice/reference"||path==="/api/voice/reference/audio"){
        const audio=path.endsWith("/audio");
        if((audio&&req.method!=="GET")||(!audio&&!["GET","POST"].includes(req.method)))return json(res,405,{error:"Unsupported reference operation"});
        if(maintenance())return json(res,503,{error:"Mikan is installing an update"});
        const controller=new AbortController();const stop=()=>controller.abort();res.once("close",stop);
        try{
          if(audio){
            const data=await voice.referenceAudio(controller.signal);if(res.destroyed)return;
            res.writeHead(200,{"Content-Type":"audio/wav","Content-Length":data.length,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});return res.end(data);
          }
          if(req.method==="GET")return json(res,200,await voice.reference(controller.signal));
          if(!req.headers["content-type"]?.toLowerCase().startsWith("application/json"))return json(res,415,{error:"Reference updates require JSON"});
          writing=true;activeWrites++;
          const body=await readJson(req,MAX_REFERENCE_BODY);
          return json(res,200,await voice.saveReference(body,controller.signal));
        }catch(error){if(!res.destroyed)return json(res,error.status||502,{error:error.status?error.message:"Local reference unavailable"});return;}
        finally{res.off("close",stop);}
      }
      if(path==="/api/voice/speak"){
        if(req.method!=="POST")return json(res,405,{error:"Voice requests are POST only"});
        if(maintenance())return json(res,503,{error:"Mikan is installing an update"});
        const body=await readJson(req,3000);
        if(!body||typeof body!=="object"||Array.isArray(body)||typeof body.text!=="string"||Object.keys(body).some(k=>!["text","conversationId","messageId","chunkIndex","chunkCount"].includes(k)))return json(res,400,{error:"Invalid voice request"});
        const linked=Object.keys(body).length!==1;
        if(linked){
          if(typeof body.conversationId!=="string"||body.conversationId.length>100||typeof body.messageId!=="string"||body.messageId.length>100||
            !Number.isInteger(body.chunkIndex)||body.chunkIndex<0||body.chunkIndex>=1000||
            (body.chunkCount!==null&&(!Number.isInteger(body.chunkCount)||body.chunkCount<1||body.chunkCount>1000||body.chunkIndex>=body.chunkCount)))
            return json(res,400,{error:"Invalid voice diagnostic context"});
          // The only unsaved message eligible for diagnostics is the guarded
          // live preview of this authenticated foreground chat. No draft
          // transcript is inserted into SQLite or passed into model history.
          if(!store.voiceMessage(body.conversationId,body.messageId)&&
            !(body.chunkCount===null&&activeChat?.voicePreview&&activeChat.conversationId===body.conversationId&&activeChat.assistantId===body.messageId&&!activeChat.controller.signal.aborted))
            return json(res,404,{error:"Assistant message not found"});
          writing=true;activeWrites++;
        }
        const controller=new AbortController();
        const stop=()=>controller.abort();
        res.once("close",stop);
        const timestamp=Date.now(),started=performance.now();
        const pendingTurn=linked&&!store.voiceMessage(body.conversationId,body.messageId)?activeChat:null;
        const record=(event)=>{
          if(!linked)return;
          const detail={timestamp,chunkCount:body.chunkCount,textChars:body.text.length,nasElapsedMs:Math.round(performance.now()-started),
            ...(pendingTurn?{duringGeneration:true}:{}),...event};
          try{
            if(store.voiceMessage(body.conversationId,body.messageId))store.recordVoiceEvent(body.conversationId,body.messageId,body.chunkIndex,detail);
            else if(pendingTurn&&pendingTurn===activeChat)pendingTurn.voiceEvents.set(body.chunkIndex,detail);
          }catch{/* Diagnostic persistence must never prevent speech. */}
        };
        try{
          const audio=await voice.speak(body.text,controller.signal);
          const audioDurationMs=Math.round((audio.length-44)/48);
          const metrics=audio.voiceMetrics;
          record({status:"synthesized",actualEngine:audio.voiceEngine??null,audioDurationMs,...(metrics??{}),
            ...(metrics&&audioDurationMs>0?{realTimeFactor:Math.round(metrics.synthesisMs/audioDurationMs*1000)/1000}:{})});
          if(res.destroyed)return;
          res.writeHead(200,{"Content-Type":"audio/wav","Content-Length":audio.length,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...(audio.voiceEngine?{"X-Mikan-Voice-Engine":audio.voiceEngine}:{})});
          return res.end(audio);
        }catch(error){
          record({status:controller.signal.aborted?"cancelled":"failed",errorCode:controller.signal.aborted?"cancelled":error.status===409?"voice-busy":error.status===400?"invalid-text":"relay-unavailable"});
          if(!res.destroyed)return json(res,error.status||502,{error:error.status?error.message:"Local voice unavailable"});return;
        }finally{res.off("close",stop);}
      }
      if(path==="/api/sentinel"){
        if(req.method!=="GET")return json(res,405,{error:"Sentinel status is read-only"});
        return json(res,200,sentinel.view());
      }
      if(path==="/api/music-library"){
        if(req.method!=="GET")return json(res,405,{error:"Music library is read-only"});
        try{return json(res,200,await queryMusicCatalog(musicCatalogFile,new URL(req.url,"http://localhost").searchParams));}
        catch(error){return json(res,error.status===400?400:503,{error:error.status===400?"Invalid music catalog query":"Music catalog not generated or unavailable"});}
      }
      if(req.method!=="GET"&&req.method!=="HEAD"){
        if(maintenance())return json(res,503,{error:"Mikan is installing an update. Please retry shortly."});
        writing=true;activeWrites++;
      }
      if(req.method==="PUT"&&path==="/api/obsidian-only"){
        const body=await readJson(req,512);
        if(typeof body?.enabled!=="boolean")return json(res,400,{error:"Expected an enabled flag"});
        if(unavailable()||activeWrites>1)return json(res,409,{error:"Wait for the current operation to finish."});
        if(body.enabled&&(!obsidianAvailable||research.get()!=="off"))
          return json(res,409,{error:"Obsidian only requires local inference, Foundations, original Dungeon files and Web research Off."});
        store.db.exec(body.enabled?"INSERT OR IGNORE INTO nas_obsidian_only VALUES(1)":"DELETE FROM nas_obsidian_only WHERE id=1");
        obsidianOnly=body.enabled;
        return json(res,200,memorySettings());
      }
      if(req.method==="GET"&&path==="/api/hindsight")return json(res,200,memorySettings());
      if(obsidianOnly&&(path.startsWith("/api/hindsight")||path==="/api/diagnostics/memory-export"||
          (writing&&(path.startsWith("/api/learning")||path.startsWith("/api/memories")))))
        return json(res,409,{error:"Memory services are paused in Obsidian only mode."});
      if(path==="/api/dungeon-proposals"){
        if(req.method==="GET")return json(res,200,dungeonProposals?.list()??{enabled:false,canPublish:false,items:[]});
        if(req.method!=="POST")return json(res,405,{error:"Invalid proposal operation"});
        if(!dungeonProposals||!models.inferenceProviderLock||!foundationLoader)return json(res,409,{error:"Private Dungeon proposals are disabled"});
        if(foregroundUnavailable()||activeWrites>1)return json(res,409,{error:"Wait for the current operation"});
        const body=await readJson(req,2048);
        if(body?.action==="dismiss")return json(res,200,dungeonProposals.dismiss(body.id));
        return json(res,200,dungeonProposals.review(body));
      }
      if(req.method==="GET"&&path==="/api/diagnostics/memory-export"){
        // Read-only owner export. No provider keys, raw config, DB dump or full chat transcripts.
        if(maintenance())return json(res,503,{error:"Mikan is installing an update"});
        const startedAt=new Date().toISOString(),live=models.view();
        const library=store.library.execute("snapshot",{});
        const events=store.db.prepare("SELECT id,conversation_id AS conversationId,assistant_id AS assistantId,kind,payload_json AS payload,created_at AS createdAt FROM nas_learning_events ORDER BY id DESC LIMIT 300").all().map(r=>({...r,payload:JSON.parse(r.payload)}));
        const jobs=store.db.prepare("SELECT assistant_id AS assistantId,user_id AS userId,conversation_id AS conversationId,status,attempts,capture_user AS captureUser,capture_character AS captureCharacter,created_at AS createdAt FROM nas_learning_jobs WHERE status IN ('queued','processing','failed') ORDER BY created_at DESC LIMIT 300").all();
        const sqlite={library,learning:store.learning.getStatus(),jobs,events,coverage:{events:events.length,eventTotal:store.db.prepare("SELECT count(*) AS n FROM nas_learning_events").get().n,jobs:jobs.length,jobTotal:store.db.prepare("SELECT count(*) AS n FROM nas_learning_jobs WHERE status IN ('queued','processing','failed')").get().n}};
        const hindsightData=hindsight.inspect?await hindsight.inspect():{status:hindsight.status(),coverage:"bank inspection unavailable"};
        const payload={schema:"mikan-memory-diagnostics",version:1,startedAt,finishedAt:new Date().toISOString(),build:BUILD,selectedProvider:live.provider,selectedModel:live.model,sqlite,hindsight:hindsightData,importStatus:hindsight.importer?.status()??null,performance:performanceReport(store.db,{days:7}),coverageNote:"Read-only sequential snapshot, not an atomic backup. Full chat transcripts, credentials/configuration, embeddings and unrelated knowledge are excluded. Saved facts, evidence and diagnostics can contain private text. Each Hindsight bank reports its coverage; recent SQLite events and outstanding jobs are capped at 300 each."};
        // Redact known credential patterns in memory text as well as evidence.
        // Production injects models, not the optional legacy config argument.
        // Scrub every configured provider's exact credential, including custom keys
        // that don't match a known prefix. Do not serialize provider configuration.
        const secrets=new Set([key,config?.key].filter(v=>typeof v==="string"&&v.length>=12));
        for(const provider of live.providers??[]){
          if(!provider.configured)continue;
          try{const secret=models.configFor(provider.provider,provider.model).key;if(typeof secret==="string"&&secret.length>=12)secrets.add(secret);}catch{/* unavailable model; still apply credential-pattern redaction */}
        }
        const scrub=value=>{let result=redactCredentials(value);for(const secret of secrets)result=result.split(secret).join("[credential removed]");return result;};
        const clean=JSON.parse(JSON.stringify(payload,(_key,value)=>typeof value==="string"?scrub(value):value));
        if(Buffer.byteLength(JSON.stringify(clean,null,2),"utf8")>8*1024*1024)return json(res,413,{error:"Memory diagnostic export exceeds 8 MB. No file was downloaded; use smaller individual chat exports for now."});
        return json(res,200,clean);
      }
      if(path==="/api/hindsight/audit"){
        if(hindsight.config().mode!=="hindsight")return json(res,409,{error:"Select Hindsight first"});
        const selected=hindsight.backend?.()??"legacy";
        if(req.method==="GET")return json(res,200,auditor.status());
        if(req.method==="POST"){
          const body=await readJson(req,256*1024);
          if(body?.backend!==selected||selected!==(hindsight.backend?.()??"legacy")||hindsight.config().mode!=="hindsight")return json(res,409,{error:"Memory backend changed; refresh"});
          if(unavailable()||activeWrites>1)return json(res,409,{error:"Wait for the current operation to finish"});
          if(body.action==="settings")return json(res,200,auditor.save(body.settings));
          if(body.action==="export")return json(res,200,await auditor.exportBatch());
          if(body.action==="import")return json(res,200,await auditor.importBatch(body.file));
          if(body.action==="cancel-export")return json(res,200,auditor.cancelBatch());
          if(body.action==="resolve")return json(res,200,await auditor.resolve({...body,action:body.resolution}));
          return json(res,400,{error:"Unknown audit action"});
        }
      }
      // Owner-authenticated native Hindsight library. Never accept arbitrary bank names.
      if(path.startsWith("/api/hindsight/library")){
        if(hindsight.config().mode!=="hindsight")return json(res,409,{error:"Select Hindsight as the active memory engine"});
        const q=new URL(req.url,"http://localhost").searchParams,scope=q.get("scope")??"owner",backend=hindsight.backend?.()??"legacy";
        if(!["owner","character"].includes(scope))return json(res,400,{error:"Invalid memory bank"});
        if(q.get("backend")!==backend)return json(res,409,{error:"Memory backend changed. Refresh the library."});
        const bank=scope==="character"?"mikan-experimental-character":"mikan-experimental-user";
        const checkBackend=()=>hindsight.config().mode==="hindsight"&&(hindsight.backend?.()??"legacy")===backend;
        const id=q.get("id");
        if(id!==null&&!/^[A-Za-z0-9_-]{1,128}$/.test(id))return json(res,400,{error:"Invalid memory ID"});
        if(req.method==="GET"&&path==="/api/hindsight/library"){
          if(id){
            const item=await hindsight.client.getMemory(bank,id);
            if(!checkBackend())return json(res,409,{error:"Memory backend changed"});
            return json(res,200,{backend,item});
          }
          const offset=Number(q.get("offset")??0),limit=Number(q.get("limit")??25),query=(q.get("q")??"").trim(),type=q.get("type")??"";
          if(!Number.isSafeInteger(offset)||offset<0||offset>1000000||!Number.isSafeInteger(limit)||limit<1||limit>100||query.length>400||!["","world","experience","observation"].includes(type))return json(res,400,{error:"Invalid memory filters"});
          const result=await hindsight.client.listMemories(bank,{offset,limit,q:query,type});
          const items=result?.items??result?.memories;
          if(!Array.isArray(items)||items.length>limit)return json(res,502,{error:"Hindsight returned an invalid library page"});
          if(!checkBackend())return json(res,409,{error:"Memory backend changed"});
          return json(res,200,{backend,scope,offset,limit,total:Number.isSafeInteger(result.total)?result.total:null,items});
        }
        if(req.method==="GET"&&path==="/api/hindsight/library/capabilities"){
          let curate=false;try{curate=await hindsight.client.curationSupported();}catch{/* unsupported or unavailable */}
          if(!checkBackend())return json(res,409,{error:"Memory backend changed"});
          return json(res,200,{curate});
        }
        if(req.method==="POST"&&path==="/api/hindsight/library/recall"){
          const body=await readJson(req,4096);
          if(typeof body?.query!=="string"||!body.query.trim()||body.query.length>400||containsCredential(body.query)||!(hindsight.eligible?.(body.query,q.get("scope")==="character"?"character":"owner")??eligibleTurn(body.query,"",{user:true,character:false}).user))return json(res,400,{error:"Recall query is empty, too long or blocked by the privacy filter"});
          if(!checkBackend())return json(res,409,{error:"Memory backend changed"});
          const result=await hindsight.context({question:body.query,history:[],scope,explicitRecall:true});
          if(!checkBackend())return json(res,409,{error:"Memory backend changed"});
          return json(res,200,{items:result.auditLines.map(line=>JSON.parse(line)),diagnostics:result.recallDiagnostics});
        }
        if(req.method==="PATCH"&&path==="/api/hindsight/library"&&id){
          if(unavailable())return json(res,409,{error:"Wait for the current memory or chat operation"});
          const body=await readJson(req,12000);
          if(body?.confirm!==true||!["edit","invalidate","restore"].includes(body.action))return json(res,400,{error:"Explicit memory curation confirmation required"});
          if(body.action==="edit"&&(typeof body.text!=="string"||!body.text.trim()||body.text.length>4000||containsCredential(body.text)))return json(res,400,{error:"Memory text must be 1–4000 characters without credentials"});
          if(!await hindsight.client.curationSupported())return json(res,409,{error:"Installed Hindsight API does not advertise memory curation"});
          if(!checkBackend())return json(res,409,{error:"Memory backend changed"});
          const item=await hindsight.client.getMemory(bank,id);
          if(!["world","experience"].includes(item?.fact_type??item?.type))return json(res,400,{error:"Derived observations cannot be edited directly. Curate their source facts."});
          if(!checkBackend()||unavailable())return json(res,409,{error:"Memory backend changed or became busy"});
          await hindsight.client.curate(bank,id,body.action==="edit"?{text:body.text.trim()}:{state:body.action==="invalidate"?"invalidated":"valid"});
          return json(res,200,{ok:true});
        }
        return json(res,404,{error:"Unknown library operation"});
      }
      if(path==="/api/hindsight/import"){
        if(!hindsight.importer)return json(res,404,{error:"Local importer unavailable"});
        if(req.method==="GET")return json(res,200,hindsight.importer.status());
        if(req.method==="POST"){
          const body=await readJson(req,4096),imp=hindsight.importer;
          if(body.action==="preview")return json(res,200,imp.preview(body.categories,body.page??0));
          if(body.action==="pause")return json(res,200,imp.pause());
          if(unavailable())return json(res,409,{error:"Wait for the current operation"});
          if(body.action==="discard")return json(res,200,imp.discard());
          if(body.action==="acknowledge")return json(res,200,imp.acknowledge(body));
          if(hindsight.backend?.()!=="local"||hindsight.config().mode!=="hindsight")return json(res,409,{error:"Save Local retrieval + Hindsight first"});
          if(body.action==="start"){
            if(Array.isArray(body.categories)&&body.categories.some(c=>c!=="messages")){const supported=await hindsight.client.archiveSupport().catch(()=>null);if(!supported)return json(res,409,{error:"Installed Hindsight does not advertise native archive import. No records were sent. Check its version before importing."});}
            if(unavailable()||hindsight.backend?.()!=="local"||hindsight.config().mode!=="hindsight")return json(res,409,{error:"Memory engine changed or became busy; retry"});
            return json(res,200,imp.start(body));
          }
          if(body.action==="resume"&&body.consent===true)return json(res,200,imp.resume());
          return json(res,400,{error:"Invalid import action or missing consent"});
        }
      }
      if(req.method==="POST"&&path==="/api/hindsight/probe"){const body=await readJson(req,1024);return json(res,200,await hindsight.probe(body?.backend));}
      if(req.method==="PUT"&&path==="/api/hindsight"){const body=await readJson(req,2048);if(unavailable()||activeWrites>1)return json(res,409,{error:"Wait for current operation"});return json(res,200,await hindsight.save(body));}
      if(req.method==="GET"&&path==="/api/updates")return json(res,200,{build:BUILD,...updates.get()});
      if(req.method==="POST"&&path==="/api/updates"){
        const body=await readJson(req,1024);
        return json(res,202,updates.queue(body?.action));
      }
      if (req.method==="GET" && path==="/api/status")
        return json(res,200,{...models.view(),...operations(),build:BUILD,voiceAvailable:voice.configured,privateSearchAvailable:!!foundationLoader&&!!models.inferenceProviderLock&&research.get()==="off"});
      if(path==="/api/coding"){
        if(req.method==="GET")return json(res,200,coding.status());
        if(req.method==="POST"){
          const body=await readJson(req,8192);
          if(body.action==="start"){
            if(unavailable()||activeWrites>1) return json(res,409,{error:"Wait for the current operation"});
            const selected=models.active();busy=true;lastInteractionAt=Date.now();
            try{return json(res,202,coding.start(body,selected,()=>{busy=false;lastInteractionAt=Date.now();}));}
            catch(e){busy=false;throw e;}
          }
          if(body.action==="stop")return json(res,200,coding.stop(body.id));
          if(body.action==="delete")return json(res,200,coding.remove(body.id));
          if(body.action==="move")return json(res,200,coding.move(body.id,body));
          if(body.action==="publish"&&body.confirm===true)return json(res,200,await coding.publish(body.id,body.digest));
          return json(res,400,{error:"Invalid coding action or approval"});
        }
      }
      if(req.method==="GET"&&path==="/api/coding/job")return json(res,200,coding.get(new URL(req.url,"http://localhost").searchParams.get("id")));
      if(req.method==="GET"&&path==="/api/model-residency")return json(res,200,await models.modelResidency());
      if(req.method==="GET"&&path==="/api/operations")return json(res,200,operations());
      if(req.method==="POST"&&path==="/api/chat/private-search/decision"){
        const body=await readJson(req,1024);
        if(!activeChat?.privateSearchGate?.decide(body))return json(res,409,{error:"Search approval is expired, invalid, or no longer pending."});
        return json(res,200,{ok:true});
      }
      if(req.method==="POST"&&path==="/api/chat/stop"){
        const body=await readJson(req,1024);
        if(!activeChat||activeChat.id!==body.id)return json(res,409,{error:"That reply is no longer running."});
        activeChat.controller.abort(Object.assign(Error("Reply stopped"),{code:"cancelled"}));
        return json(res,200,operations());
      }
      if(req.method==="GET"&&path==="/api/knowledge")return json(res,200,knowledge.status());
      if(req.method==="GET"&&path==="/api/knowledge/document"){
        const q=new URL(req.url,"http://localhost").searchParams;return json(res,200,knowledge.inspect(q.get("kind"),q.get("id")));
      }
      if(req.method==="POST"&&path==="/api/knowledge"){
        const body=await readJson(req,100000);if(unavailable()||maintenance())return json(res,409,{error:"Wait for Mikan to become idle"});
        const actions={connect:()=>knowledge.connect(body.secret),refresh:()=>knowledge.refresh(),settings:()=>knowledge.settings(body.patch),sync:()=>knowledge.sync(body.sourceId),disconnect:()=>knowledge.disconnect(),remove:()=>knowledge.remove(body.kind,body.id),refreshWeb:async()=>{busy=true;try{await knowledge.cachedRead(body.id,{fresh:true});return knowledge.status();}finally{busy=false;}}};
        if(!Object.hasOwn(actions,body.action))return json(res,400,{error:"Unknown knowledge action"});
        return json(res,200,await actions[body.action]());
      }
      if(path==="/api/brain-lab/chat"&&["POST","DELETE"].includes(req.method)){
        if(foregroundUnavailable())return json(res,409,{error:"Mikan is responding"});
        if(req.method==="POST")return json(res,201,lab.create());
        lab.close();return json(res,200,{ok:true});
      }
      if(req.method==="GET"&&path==="/api/research")return json(res,200,{mode:research.get(),engine:research.engine()});
      if(req.method==="PUT"&&path==="/api/research"){
        const body=await readJson(req,1024);if(unavailable())return json(res,409,{error:"Wait for current reply"});
        if(body?.engine!==undefined&&!["legacy","native"].includes(body.engine))return json(res,400,{error:"Invalid research engine"});
        if(obsidianOnly&&body?.mode!==undefined&&body.mode!=="off")return json(res,409,{error:"Turn off Obsidian only before leaving private chat."});
        if(body?.mode!==undefined)research.save(body.mode);
        if(body?.engine!==undefined)research.saveEngine(body.engine);
        return json(res,200,{mode:research.get(),engine:research.engine()});
      }
      if(req.method==="POST"&&path==="/api/research/test"){
        if(unavailable())return json(res,409,{error:"Wait for current reply"});
        try{const results=await search("SearXNG search engine",false);return json(res,200,{ok:true,count:results.length});}catch{return json(res,503,{error:"Cannot reach SearXNG or its upstream engines"});}
      }
      if(req.method==="GET"&&path==="/api/token-usage")return json(res,200,models.tokenUsage());
      if(req.method==="GET"&&path==="/api/performance"){const q=new URL(req.url,"http://localhost").searchParams;return json(res,200,performanceReport(store.db,{days:Number(q.get("days")??7)}));}
      if(req.method==="GET"&&path==="/api/models")return json(res,200,models.view());
      if(req.method==="GET"&&path==="/api/models/arli")return json(res,200,await models.refreshArliModels());
      if(req.method==="POST"&&path==="/api/models/custom")return json(res,200,await models.refreshCustomModels());
      if(req.method==="PUT"&&path==="/api/models"){
        const patch=await readJson(req,4096);
        if(foregroundUnavailable())return json(res,409,{error:"Stop or finish the current foreground operation before switching models."});
        const saved=models.save(patch);
        memoryAbort?.abort();lastInteractionAt=Date.now();
        return json(res,200,saved);
      }
      if (req.method==="GET" && path==="/api/profile")
        return json(res,200,exportCompanionProfile(currentProfile(promptFile,store)));
      if (req.method==="PUT" && path==="/api/profile") {
        const body=await readJson(req,64000);
        let profile;
        try {profile=importCompanionProfile(body);} catch(error) {return json(res,400,{error:error.message});}
        return json(res,200,exportCompanionProfile(store.saveProfile(profile)));
      }
      if (req.method==="GET" && path==="/api/conversations")
        return json(res,200,{conversations:store.conversations()});
      if (req.method==="POST" && path==="/api/conversations") {
        if (foregroundUnavailable()) return json(res,409,{error:"Mikan is responding"});
        lastInteractionAt=Date.now();
        return json(res,201,store.newConversation());
      }
      // Owner-authorized, complete export. Do not widen the normal chat/history window.
      const exportMatch=path.match(/^\/api\/conversations\/([\w-]+)\/export$/);
      if(req.method==="GET"&&exportMatch){
        const id=exportMatch[1];
        if(!store.exists(id))return json(res,404,{error:"Conversation not found"});
        const live=models.view();
        // Derived, conversation-local data is visible only in this owner-authorized export.
        const checkpoint=store.db.prepare("SELECT through_id AS throughMessageId,summary,updated_at AS updatedAt FROM nas_context_checkpoints WHERE conversation_id=?").get(id);
        const payload={service:"nas",configuredProvider:live.provider,configuredModel:live.model,serverBuild:BUILD,conversation:id,messages:store.messages(id,-1),memoryEvents:store.learning.diagnostics(id,-1),ttsEvents:store.voiceDiagnostics(id),...(checkpoint?{contextCheckpoint:{...checkpoint,enabled:live.inferenceProviderLock==="custom"&&live.autoCompaction===true}}:{})};
        if(Buffer.byteLength(JSON.stringify(payload),"utf8")>8*1024*1024)return json(res,413,{error:"Conversation export exceeds 8 MB. No messages were truncated."});
        return json(res,200,payload);
      }
      const voiceLogMatch=path.match(/^\/api\/conversations\/([\w-]+)\/voice-diagnostics$/);
      if(req.method==="GET"&&voiceLogMatch){
        const id=voiceLogMatch[1];
        if(!store.exists(id))return json(res,404,{error:"Conversation not found"});
        return json(res,200,{ttsEvents:store.voiceDiagnostics(id,80)});
      }
      const match=path.match(/^\/api\/conversations\/([\w-]+)\/messages$/);
      if (req.method==="GET" && match) {
        const items=store.messages(match[1]);
        return items?json(res,200,{messages:items}):json(res,404,{error:"Conversation not found"});
      }
      if(req.method==="GET"&&path==="/api/learning/events"){
        const value=new URL(req.url||"/","http://localhost").searchParams.get("after");
        const after=value===null?null:Number(value);
        if(after!==null&&(!Number.isSafeInteger(after)||after<0))return json(res,400,{error:"Invalid event cursor"});
        return json(res,200,store.learning.events(after));
      }
      const diagnostics=path.match(/^\/api\/learning\/diagnostics\/([\w-]+)$/);
      if(req.method==="GET"&&diagnostics)return json(res,200,{events:store.learning.diagnostics(diagnostics[1])});
      if(req.method==="GET"&&path==="/api/learning")return json(res,200,store.learning.getStatus());
      if(req.method==="PUT"&&path==="/api/learning"){
        if(hindsight.config().mode!=="sqlite")return json(res,409,{error:"SQLite Legacy is inactive; change Hindsight capture in memory engine settings."});
        const value=await readJson(req,2048);
        return json(res,200,store.learning.setSettings(value));
      }
      if(req.method==="POST"&&path==="/api/learning/retry"){if(hindsight.config().mode!=="sqlite")return json(res,409,{error:"SQLite Legacy is inactive"});return json(res,200,store.learning.retry());}
      if(req.method==="POST"&&path==="/api/learning/review"){
        if(hindsight.config().mode!=="sqlite")return json(res,409,{error:"SQLite Legacy is inactive"});
        const body=await readJson(req,2048);
        if(unavailable())return json(res,409,{error:"Wait for the current model request"});
        return json(res,200,store.learning.resolve(body.id,body.action));
      }
      if (req.method==="GET" && path==="/api/library")
        return json(res,200,obsidianOnly?{facts:[],characterFacts:[],interests:[],sessionSummaries:[]}:store.library.execute("snapshot",{}));
      if (req.method==="POST" && path==="/api/library") {
        const body=await readJson(req,3500000);
        if(unavailable()) return json(res,409,{error:"Wait for the current model request before changing memories"});
        if(!body||typeof body.action!=="string")return json(res,400,{error:"Invalid memory request"});
        if(memoryMode()!=="sqlite"&&body.action!=="deleteChat")return json(res,409,{error:"SQLite Legacy is inactive; switch engines to edit its library."});
        return json(res,200,store.library.execute(body.action,body.args??{}));
      }
      if (req.method==="GET" && path==="/api/memories")
        return json(res,200,{memories:obsidianOnly?[]:store.listMemories()});
      if (req.method==="POST" && path==="/api/memories") {
        if(hindsight.config().mode==="hindsight")return json(res,409,{error:"SQLite Legacy is inactive"});
        const body=await readJson(req,2048);
        if (typeof body.fact!=="string" || !body.fact.trim() || body.fact.length>800)
          return json(res,400,{error:"Memory must be 1-800 characters"});
        store.addMemory(body.fact);
        return json(res,201,{ok:true});
      }
      const del=path.match(/^\/api\/memories\/(\d+)$/);
      if (req.method==="DELETE" && del) return json(res,200,{removed:store.removeMemory(Number(del[1]))});
      if (req.method==="POST" && path==="/api/chat") {
        if (foregroundUnavailable()) return json(res,409,{error:"Mikan is already responding"});
        const body=await readJson(req);
        const question=typeof body.text==="string"?body.text.trim():"";
        const conversationId=body.conversationId;
        if (!question || question.length>4000 || !/^[\w-]{1,100}$/.test(conversationId||""))
          return json(res,400,{error:"Invalid conversation or message (limit: 4000 characters)"});
        if(containsCredential(question))return json(res,400,{error:"That looks like an API credential. Enter it in Models & providers, not chat. It was not saved or sent to a model."});
        const transcript=lab.find(conversationId);
        const store=transcript??ownerStore;
        if (!store.exists(conversationId)) return json(res,404,{error:"Conversation not found"});
        if (foregroundUnavailable()) return json(res,409,{error:"Mikan is already responding"});
        if(body.labReasoningEffort!==undefined){
          if(!transcript)return json(res,400,{error:"Reasoning override is only available in Brain Lab"});
          if(typeof body.labReasoningEffort!=="string"||!models.view().reasoningOptions?.includes(body.labReasoningEffort))
            return json(res,400,{error:"Unsupported reasoning effort for active model"});
        }
        const messageId=body.messageId;
        const expectedLast=body.expectedLastMessageId;
        if(messageId!==undefined&&(typeof messageId!=="string"||!/^[-\w]{1,100}$/.test(messageId)))
          return json(res,400,{error:"Invalid message ID"});
        if(expectedLast!==undefined&&expectedLast!==null&&(typeof expectedLast!=="string"||!/^[-\w]{1,100}$/.test(expectedLast)))
          return json(res,400,{error:"Invalid conversation position"});
        const tail=store.messages(conversationId,2),last=tail.at(-1),beforeLast=tail.at(-2);
        let retryUser=null;
        if(messageId!==undefined){
          const existing=last?.id===messageId?last:beforeLast?.id===messageId?beforeLast:null;
          if(existing){
            if(existing.role!=="user"||existing.content!==question)return json(res,409,{error:"Message no longer matches the original request. Reopen the chat."});
            if(last.role==="assistant"&&beforeLast?.id===messageId){
              // The reply survived a transport failure. Return it without another inference or learning job.
              res.writeHead(200,{"Content-Type":"text/event-stream; charset=utf-8","Cache-Control":"no-cache, no-transform","X-Accel-Buffering":"no","X-Content-Type-Options":"nosniff"});
              sse(res,"done",{message:last});return res.end();
            }
            if(last.id!==messageId)return json(res,409,{error:"Only the latest unanswered message can be retried. Reopen the chat."});
            retryUser=existing;
          }else{
            if(store.db.prepare("SELECT 1 FROM messages WHERE id=?").get(messageId)||expectedLast===undefined||expectedLast!==(last?.id??null))
              return json(res,409,{error:"Conversation changed. Reopen the chat before sending again."});
          }
        }
        // Keep recent failed attempts even after a successful retry. The
        // records contain only existing diagnostic metadata, never prompts.
        const failedAttempt=retryUser?.inference?.outcome==="failed"?retryUser.inference:null;
        const previousAttempts=failedAttempt?[
          ...(Array.isArray(failedAttempt.previousAttempts)?failedAttempt.previousAttempts:[]),
          Object.fromEntries(Object.entries(failedAttempt).filter(([name])=>["provider","requestedModel","actualModel","outcome","upstreamStatus","errorCode","timing","failedAt","requestTimeoutMs","firstOutputTimeoutMs","streamIdleTimeoutMs"].includes(name)))
        ].slice(-10):[];
        const activeModel=models.active(),selected=body.labReasoningEffort===undefined?activeModel:{...activeModel,reasoningEffort:body.labReasoningEffort},mode=research.get();
        if(obsidianOnly&&(!obsidianAvailable||mode!=="off"||selected.provider!=="custom"||!selected.localInference))
          return json(res,409,{error:"Obsidian only is unavailable. Check local inference, Foundations, Dungeon files and Web research Off."});
        if(body.streamSpeech!==undefined&&typeof body.streamSpeech!=="boolean")return json(res,400,{error:"Invalid streaming speech option"});
        if(body.privateSearch!==undefined&&typeof body.privateSearch!=="boolean")return json(res,400,{error:"Invalid private search option"});
        if(body.privateSearch===true&&(!foundationLoader||!models.inferenceProviderLock||selected.provider!==models.inferenceProviderLock||mode!=="off"))return json(res,409,{error:"Approved private search requires locked private Foundation mode with Web research Off."});
        const timeoutMetadata=selected.provider==="arli"?{firstOutputTimeoutMs:(selected.arliFirstOutputSeconds??90)*1000,streamIdleTimeoutMs:(selected.arliStreamIdleSeconds??60)*1000}:{requestTimeoutMs:selected.localEngine==="radiance"?300000:120000};
        try{foundationPlan(store.db,conversationId,{enabled:!!foundationLoader,provider:selected.provider,localInference:selected.localInference,mode});}catch(e){return json(res,e.status??409,{error:e.message});}
        if(!models.available(selected.provider))return json(res,429,{error:"NAS cloud request budget reached. Try again later or select another provider."});
        const diagnostic=transcript?observeTurn({build:BUILD,selected,mode,requestModel,scrub:value=>{
          let clean=redactCredentials(value);
          for(const secret of [key,selected.key,config?.key])if(secret)clean=clean.split(secret).join("[credential removed]");
          return clean;
        }}):null;
        if(diagnostic){
          diagnostic.report.memoryMode=memoryMode();
          lab.hold();
        }
        busy=true;lastInteractionAt=Date.now();
        const controller=new AbortController(),signal=controller.signal;
        activeChat={id:randomUUID(),controller,conversationId,messageId:messageId??null,assistantId:randomUUID(),voicePreview:false,voiceEvents:new Map()};
        const turn=activeChat;
        const persistVoiceEvents=saved=>{
          for(const [index,event] of turn.voiceEvents)try{store.recordVoiceEvent(conversationId,saved.id,index,event);}catch{/* Diagnostics never block chat. */}
          turn.voiceEvents.clear();
        };
        let user,heartbeat,privateSearchGate,retainedPreview="";const trace=turnTrace(mode);
        try {
        // Only drain learning when it shares the foreground provider.
        await trace.measure("memory-yield",()=>interruptMemory(signal,selected.provider));
        signal.throwIfAborted();
        if(!models.available(selected.provider))return json(res,429,{error:"NAS cloud request budget reached. Try again later or select another provider."});
        if(res.destroyed)return;
        const prior=retryUser?beforeLast:last;
        user=retryUser??store.append(conversationId,"user",question,null,messageId,{privateSearchOffered:body.privateSearch===true});
        activeChat.messageId=user.id;
        res.writeHead(200,{"Content-Type":"text/event-stream; charset=utf-8",
          "Cache-Control":"no-cache, no-transform","X-Accel-Buffering":"no",
          "X-Content-Type-Options":"nosniff"});
          // Flush immediately and send SSE comments while the provider is thinking.
          // Comments do not enter the message text or invoke any model.
          res.flushHeaders();res.write(": connected\n\n");
          if(diagnostic)sse(res,"lab-start",{id:activeChat.id});
          heartbeat=setInterval(()=>{if(!res.destroyed&&!res.writableEnded)res.write(": keepalive\n\n");},10000);
          res.once("close",()=>{clearInterval(heartbeat);privateSearchGate?.close();});
          if(body.privateSearch===true){
            privateSearchGate=createPrivateSearchGate({search,secretCheck:auditSecretCheck,validate:q=>validateAgentQuery(q,privateIdentityFacts(store.listMemories(2000))),signal,onPending:request=>{if(res.destroyed||res.writableEnded)throw Error("Approval channel closed");sse(res,"private-search",{request});}});
            activeChat.privateSearchGate=privateSearchGate;
          }
          const propose=drafts=>diagnostic
            ?diagnostic.draft(drafts,()=>dungeonProposals.stage(conversationId,drafts,{previewDb:transcript.db}))
            :dungeonProposals.stage(conversationId,drafts);
          const {answer,memory,researched}=await executeNasTurn({store,conversationId,question,selected,mode,promptFile,requestModel:diagnostic?.observe??requestModel,trace,signal,foundationLoader,privateSearch:privateSearchGate?.request,dungeonFiles:!!models.inferenceProviderLock?dungeonFiles:undefined,dungeonPropose:!!models.inferenceProviderLock&&dungeonProposals?propose:undefined,runtime:{memoryMode:memoryMode(),memoryBackend:hindsight.backend?.()??"legacy",sentinel:models.inferenceProviderLock==="custom"&&selected.localInference===true&&sentinel.enabled()?()=>sentinel.view():undefined},publicAgent:research.engine()==="native",search,read:(url,opts)=>knowledge.cachedRead(url,opts),knowledge,dungeonSearch:!obsidianOnly&&!!models.inferenceProviderLock&&hindsight.backend?.()==="local"?dungeonSearch:undefined,privateMemoryEngine:!!models.inferenceProviderLock&&hindsight.backend?.()==="local"&&memoryMode()==="hindsight"?args=>hindsight.context(args):undefined,memoryEngine:memoryMode()==="hindsight"?args=>hindsight.context(args):undefined,retrievalStrategy:hindsight.config().retrievalStrategy,
            canRequest:(slots=1)=>models.available(selected.provider,slots),reserve:()=>models.reserve(selected.provider),
            streamNative:body.streamNative===true&&selected.nativeStreaming!==false&&["arli","nvidia","groq","cerebras","custom"].includes(selected.provider),onPreview:(part,retainOnStop=false)=>{
              retainedPreview=retainOnStop?part:"";
              turn.voicePreview=!!part&&retainOnStop&&body.streamSpeech===true&&body.privateSearch!==true&&voice.configured&&!diagnostic;
              sse(res,"preview",{text:part,...(turn.voicePreview?{speechMessageId:turn.assistantId}:{})});
            },onDelta:part=>sse(res,"delta",{text:part}),activity:event=>{if(diagnostic){diagnostic.report.activity.push(event);return;}try{store.learning.recordSearch(conversationId,user.id,event);}catch{console.error("Could not record NAS research activity");}}});
          signal.throwIfAborted();
          const saved=store.append(conversationId,"assistant",answer,{provider:selected.provider,requestedModel:selected.model,actualModel:trace.actualModel(),outcome:"completed",...timeoutMetadata,...(previousAttempts.length?{previousAttempts}:{}),...(researched.truncated?{truncated:true}:{}),memoryEngine:researched.foundationUsed?(memory.engine??"foundation-only"):hindsight.config().mode,timing:trace.snapshot(),...(researched.dungeonUsed?{dungeonUsed:true}:{}),...(researched.foundationUsed?{foundationUsed:true}:{}),...(researched.task?{researchTask:researched.task}:{}),...(researched.agentEvidence?.length?{agentEvidence:researched.agentEvidence}:{}),...(researched.retrievalEvents?{retrievalEvents:researched.retrievalEvents}:{}),...(researched.sources.length?{sources:researched.sources.map(({content,...source})=>source)}:{})},turn.assistantId);
          persistVoiceEvents(saved);
          if(retryUser?.inference?.outcome==="failed")store.recordInference(user.id,null);
          if(diagnostic)diagnostic.report.recall={ids:memory.ids,lines:memory.auditLines,diagnostics:memory.recallDiagnostics};
          else if(!obsidianOnly)store.library.markRecalled(memory.ids);
          if(!diagnostic)try{store.learning.recordRecall(conversationId,saved.id,memory.auditLines);}catch{console.error('Could not record NAS memory recall activity');}
          try{
            const history=store.messages(conversationId,80);
            const prefs=hindsight.config();
            const privateChat=isFoundationChat(store.db,conversationId);
            const enqueue=(message,consent,bank)=>{
              const eligible=hindsight.enqueue(message,conversationId,consent,bank,transcript?.db);
              return diagnostic?diagnostic.capture("hindsight",message.role,eligible):eligible;
            };
            const skip=()=>{if(diagnostic)diagnostic.report.captureSkipped=true;
              else store.learning.recordKnowledgeSkip(conversationId,saved.id);};
            if(obsidianOnly){
              if(diagnostic)diagnostic.report.captureSkipped=true;
            }else if(privateChat&&foundationOwnerCaptureAllowed({enabled:foundationOwnerCapture,selected,mode,backend:hindsight.backend?.(),prefs,researched,user,history})){
              // Never retain assistant, Foundation or tool text from this path.
              if(enqueue(user,prefs.capture)){
                if(!diagnostic)store.learning.recordSearch(conversationId,user.id,{title:"Private owner memory queued",detail:"Owner message only; local Hindsight extraction after idle",lines:[]});
              }else skip();
            }else if(researched.truncated||privateChat||researched.local||researched.dungeonUsed||history.some(m=>m.inference?.dungeonUsed===true||m.inference?.sources?.some(s=>s.kind==="notion"||s.kind==="cached-web")))skip();
            else if(prefs.mode==="hindsight"){
              enqueue(user,prefs.capture);
              if(prefs.captureCharacter&&eligibleTurn(user.content,saved.content,{user:false,character:true}).character)enqueue(saved,true,"mikan-experimental-character");
            }else{
              const flags=store.learning.enqueue(user,saved,conversationId,prior?.role==="assistant"?prior.content:"",{preview:!!diagnostic});
              if(diagnostic)for(const role of ["user","character"])diagnostic.capture("sqlite",role,flags[role]);
            }
          }catch{if(diagnostic)diagnostic.report.captureError=true;console.error("Could not queue NAS memory extraction");}
          if(diagnostic)sse(res,"lab-report",diagnostic.export());
          sse(res,"done",{message:saved});
        } catch(error) {
          // Do not leak upstream response bodies or credentials to the browser.
          const upstreamStatus=Number.isInteger(error?.upstreamStatus)?error.upstreamStatus:null;
          const errorCode=signal.aborted?"cancelled":typeof error?.code==="string"&&/^[a-zA-Z0-9_-]{1,64}$/.test(error.code)?error.code:null;
          const failure={provider:selected.provider,requestedModel:selected.model,actualModel:trace.actualModel(),outcome:"failed",upstreamStatus,failedAt:Date.now(),...timeoutMetadata,...(previousAttempts.length?{previousAttempts}:{}),...(errorCode?{errorCode}:{}),timing:trace.snapshot()};
          if(user)store.recordInference(user.id,failure);
          // Retain only guarded Radiance prose published before an explicit stop.
          // Cleared previews, raw provider deltas and other failures are not saved.
          const stoppedReply=user&&signal.aborted&&signal.reason?.code==="cancelled"&&retainedPreview.trim()
            ?store.append(conversationId,"assistant",retainedPreview,{...failure,truncated:true},turn.assistantId):null;
          if(stoppedReply)persistVoiceEvents(stoppedReply);
          if(diagnostic&&res.headersSent){
            diagnostic.report.failure={upstreamStatus,errorCode,timing:trace.snapshot()};
            sse(res,"lab-report",diagnostic.export());
          }
          console.error("NAS chat failed:",selected.provider,selected.model,upstreamStatus??(typeof error?.code==="string"&&/^[a-zA-Z0-9_-]{1,64}$/.test(error.code)?error.code:"request/stream error"));
          if(stoppedReply){sse(res,"done",{message:stoppedReply});}
          else if (!res.headersSent) json(res,signal.aborted?409:500,{error:signal.aborted?"Reply stopped.":"Could not prepare the conversation"});
          else sse(res,"error",{error:replyFailureMessage(selected,errorCode,upstreamStatus,error?.status,timeoutMetadata)});
        } finally {
          if(diagnostic)lab.idle();
          privateSearchGate?.close();clearInterval(heartbeat);lastInteractionAt=Date.now();activeChat=null;busy=false;
          res.end();
        }
        return;
      }
      json(res,404,{error:"Not found"});
    } catch(error) {
      console.error("NAS request error:",String(error?.message||error).slice(0,180));
      if (!res.headersSent) json(res,error.status||500,{error:error.status?error.message:"Request failed"});
      else res.end();
    }finally{if(writing)activeWrites--;}
  });
  server.requestTimeout=30000;
  const timer=setInterval(()=>{
    if(memoryMode()!=="sqlite"||maintenance()||unavailable()||activeWrites>0||Date.now()-lastInteractionAt<memoryIdleMs)return;
    let selected;try{
      selected=!models.inferenceProviderLock&&store.learning.settings().extractionProvider==="groq"
        ?{...models.configFor("groq","openai/gpt-oss-20b"),reasoningEffort:"low"}
        :models.active();
    }catch{return;} // Missing key: leave queued jobs intact; never fall back to chat.
    // One background request plus two spare request slots for chat.
    // This is admission headroom, not a guarantee of remaining token quota.
    if(!models.available(selected.provider,3))return;
    // The independent Groq worker is deliberately paced for small free-tier TPM budgets.
    if(selected.provider==="groq"&&models.quota("groq").requestsLastMinute>0)return;
    const controller=new AbortController();memoryAbort=controller;memoryProvider=selected.provider;
    memoryTask=store.learning.processNext(args=>{
      controller.signal.throwIfAborted();
      models.reserve(selected.provider);
      // Arli permits one in-flight request. Let an already dispatched call drain;
      // the worker still sees its abort and will not commit or start another call.
      return requestModel({...args,signal:selected.provider==="arli"?undefined:controller.signal},"memory");
    },selected,{signal:controller.signal}).catch(()=>console.error("NAS memory worker failed")).finally(()=>{
      memoryTask=null;memoryAbort=null;memoryProvider=null;
    });
  },memoryPollMs);
  timer.unref();
  const dreamTimer=setInterval(()=>{if(obsidianOnly||maintenance()||unavailable()||activeWrites)return;const allowLlm=models.available(hindsight.backend?.()==="local"?models.view().provider:"nvidia",3);if(!allowLlm&&hindsight.backend?.()!=="local")return;void hindsight.tick({idleMs:Date.now()-lastInteractionAt,consent:hindsight.config().capture,characterConsent:hindsight.config().captureCharacter,allowLlm}).catch(()=>console.error("Hindsight background worker failed"));},30000);
  const auditTimer=setInterval(()=>{
    if(obsidianOnly||maintenance()||unavailable()||activeWrites||Date.now()-lastInteractionAt<memoryIdleMs||!auditor.eligible())return;
    let selected;try{const reviewer=auditor.settings().provider;selected=reviewer==="nvidia"?{...models.configFor("nvidia","nvidia/nemotron-3-ultra-550b-a55b"),reasoningEffort:"high"}:reviewer==="groq"?{...models.configFor("groq","openai/gpt-oss-20b"),reasoningEffort:"low"}:reviewer==="arli"?models.configFor("arli",models.view().providers.find(p=>p.provider==="arli").model):models.active();}catch{return;}
    if(!models.available(selected.provider,3)||models.quota(selected.provider).requestsLastMinute>0)return;
    const controller=new AbortController();memoryAbort=controller;memoryProvider=selected.provider;
    memoryTask=auditor.tick(args=>{controller.signal.throwIfAborted();models.reserve(selected.provider);return requestModel({...args,config:selected,agentEffort:selected.reasoningEffort,rejectTruncated:true,metricStage:"memory-audit",signal:selected.provider==="arli"?undefined:controller.signal},"memory");},controller.signal).catch(()=>console.error("Hindsight audit batch failed")).finally(()=>{memoryTask=null;memoryAbort=null;memoryProvider=null;});
  },60000);
  auditTimer.unref();
  dreamTimer.unref();server.once("close",()=>{lab.close();clearInterval(timer);clearInterval(dreamTimer);clearInterval(auditTimer);memoryAbort?.abort();briefing.close();});
  server.codingShutdown=()=>coding.shutdown();
  return server;
}

export function startServer(env=process.env) {
  const store=openStore(env.MIKAN_DB_PATH||"/data/mikan-memory.sqlite3");
  const models=providerSettings({env,db:store.db,file:join(dirname(env.MIKAN_DB_PATH||"/data/mikan-memory.sqlite3"),".mikan-provider-settings.json")});
  const knowledge=createKnowledge({db:store.db,read:readWeb,file:join(dirname(env.MIKAN_DB_PATH||"/data/mikan-memory.sqlite3"),".mikan-notion-secret")});
  const personalMemory=env.MIKAN_HINDSIGHT_PERSONAL_MEMORY==="1";
  if(env.MIKAN_HINDSIGHT_PERSONAL_MEMORY&&env.MIKAN_HINDSIGHT_PERSONAL_MEMORY!=="0"&&!personalMemory)throw Error("Invalid MIKAN_HINDSIGHT_PERSONAL_MEMORY");
  if(personalMemory&&!models.inferenceProviderLock)throw Error("Personal memory requires approved locked inference");
  const secretCheck=value=>{
    if(typeof value!=="string")return false;
    if([env.MIKAN_REMOTE_KEY,env.MIKAN_HINDSIGHT_KEY,env.MIKAN_HINDSIGHT_LOCAL_KEY].some(k=>typeof k==="string"&&k.length>=12&&value.includes(k)))return true;
    for(const p of models.view().providers){if(!p.configured)continue;try{const k=models.configFor(p.provider,p.model).key;if(typeof k==="string"&&k.length>=12&&value.includes(k))return true;}catch{}}
    return false;
  };
  const foundationEnabled=env.MIKAN_FOUNDATION_ENABLED==="1";
  if(env.MIKAN_FOUNDATION_ENABLED&&env.MIKAN_FOUNDATION_ENABLED!=="0"&&!foundationEnabled)throw Error("Invalid MIKAN_FOUNDATION_ENABLED");
  if(foundationEnabled&&!models.inferenceProviderLock)throw Error("Private Foundation requires approved locked inference");
  const foundationOwnerCapture=env.MIKAN_FOUNDATION_OWNER_CAPTURE==="1";
  if(env.MIKAN_FOUNDATION_OWNER_CAPTURE&&env.MIKAN_FOUNDATION_OWNER_CAPTURE!=="0"&&!foundationOwnerCapture)throw Error("Invalid MIKAN_FOUNDATION_OWNER_CAPTURE");
  if(foundationOwnerCapture&&(!foundationEnabled||models.inferenceProviderLock!=="custom"))throw Error("Private owner capture requires Foundation and host-pinned local inference");
  const dungeonFilesEnabled=env.MIKAN_DUNGEON_FILES_ENABLED==="1";
  if(env.MIKAN_DUNGEON_FILES_ENABLED&&env.MIKAN_DUNGEON_FILES_ENABLED!=="0"&&!dungeonFilesEnabled)throw Error("Invalid MIKAN_DUNGEON_FILES_ENABLED");
  if(dungeonFilesEnabled&&(!foundationEnabled||!models.inferenceProviderLock))throw Error("Original Dungeon files require private Foundation and approved locked inference");
  const proposalsEnabled=env.MIKAN_DUNGEON_PROPOSALS_ENABLED==="1";
  const publishEnabled=env.MIKAN_DUNGEON_PUBLISH_ENABLED==="1";
  for(const name of ["MIKAN_DUNGEON_PROPOSALS_ENABLED","MIKAN_DUNGEON_PUBLISH_ENABLED"])if(env[name]&&!["0","1"].includes(env[name]))throw Error("Invalid "+name);
  if(proposalsEnabled&&(!foundationEnabled||!dungeonFilesEnabled||!models.inferenceProviderLock))throw Error("Dungeon proposals require original notes, private Foundation and approved locked inference");
  if(publishEnabled&&!proposalsEnabled)throw Error("Dungeon publishing requires proposals");
  const dungeonProposals=proposalsEnabled?createDungeonProposals({db:store.db,outputRoot:publishEnabled?"/dungeon-approved-drafts":null,secretCheck}):undefined;
  const dungeonEnabled=env.MIKAN_DUNGEON_ENABLED==="1";
  if(dungeonEnabled&&!models.inferenceProviderLock)throw Error("Dungeon requires approved locked inference");
  const localClient=createHindsightClient({url:env.MIKAN_HINDSIGHT_LOCAL_URL||"http://hindsight-local:8888",key:env.MIKAN_HINDSIGHT_LOCAL_KEY||""});
  const hindsight=createHindsightRouter({db:store.db,localOnly:!!models.inferenceProviderLock,personalMemory,foundationOwnerCapture,secretCheck,legacyClient:createHindsightClient({url:env.MIKAN_HINDSIGHT_URL||"http://hindsight-test:8888",key:env.MIKAN_HINDSIGHT_KEY||""}),localClient});
  const server=makeServer({store,models,knowledge,hindsight,codingConfig:codingOptions(env),voiceConfig:voiceOptions(env),sentinelTokenFile:join(dirname(env.MIKAN_DB_PATH||"/data/mikan-memory.sqlite3"),".sentinel-token"),workshopOptions:{repository:env.MIKAN_WORKSHOP_REPOSITORY,branch:env.MIKAN_WORKSHOP_BRANCH,token:env.MIKAN_WORKSHOP_GITHUB_TOKEN},briefingProviders:freeProviders(env.MIKAN_BRIEFING_FREE_PROVIDERS??"openrouter"),foundationOwnerCapture,dungeonProposals,dungeonFiles:dungeonFilesEnabled?createDungeonFileSearch({maxBytes:dungeonByteBudget(env.MIKAN_DUNGEON_MAX_BYTES),secretCheck}):undefined,foundationLoader:foundationEnabled?createFoundationLoader({secretCheck:value=>containsCredential(value)||secretCheck(value)}):undefined,dungeonSearch:dungeonEnabled?createDungeonSearch({client:localClient,secretCheck}):undefined,research:researchSettings(store.db),key:env.MIKAN_REMOTE_KEY,
    promptFile:env.MIKAN_SYSTEM_PROMPT_FILE||"/data/persona.txt"});
  const port=Number(env.PORT||3847);
  server.listen(port,"0.0.0.0",()=>console.log("Mikan NAS ready on port "+port+" ("+models.view().provider+")"));
  const shutdown=async()=>{await server.codingShutdown();server.close(()=>{store.db.close();process.exit(0);});};
  process.once("SIGTERM",shutdown);
  process.once("SIGINT",shutdown);
  return server;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) startServer();


