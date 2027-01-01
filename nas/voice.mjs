// An operator-configured private speech relay. Only bounded speech and
// owner-approved reference edits; no arbitrary destinations or voice paths.
import {isIP} from "node:net";
export const MAX_VOICE_TEXT=420,MAX_VOICE_BYTES=2*1024*1024;
export const MAX_REFERENCE_BYTES=6*1024*1024,MAX_REFERENCE_BODY=8*1024*1024+32768;
const MAX_TRANSCRIPT=4000;
const problem=(status,message)=>Object.assign(Error(message),{status});
function privateAddress(host){
  if(isIP(host)!==4)return false;
  const [a,b]=host.split(".").map(Number);
  return a===127||a===10||a===192&&b===168||a===172&&b>=16&&b<=31||a===100&&b>=64&&b<=127;
}
export function voiceOptions(env=process.env){
  const raw=(env.MIKAN_TTS_RELAY_URL||"").trim(),token=(env.MIKAN_TTS_RELAY_TOKEN||"").trim();
  if(!raw&&!token)return {};
  // Fail closed without breaking chat if the optional speech config is invalid.
  try{
    const url=new URL(raw);
    const privateHost=privateAddress(url.hostname)||(url.protocol==="https:"&&url.hostname.endsWith(".ts.net"));
    if(!["http:","https:"].includes(url.protocol)||!privateHost||url.username||url.password||url.search||url.hash||url.pathname!=="/"||token.length<32||token.length>256||!/^[\x21-\x7e]+$/.test(token))return {};
    return {url:url.origin,token};
  }catch{return {};}
}
export function normalizePocketWav(input){
  const buf=Buffer.from(input);
  if(buf.length<46||buf.length>MAX_VOICE_BYTES||buf.toString("ascii",0,4)!=="RIFF"||buf.toString("ascii",8,16)!=="WAVEfmt "||buf.readUInt32LE(16)!==16||buf.readUInt16LE(20)!==1||buf.readUInt16LE(22)!==1||buf.readUInt32LE(24)!==24000||buf.readUInt16LE(32)!==2||buf.readUInt16LE(34)!==16||buf.toString("ascii",36,40)!=="data"||(buf.length-44)%2!==0)throw problem(502,"Voice service returned invalid PCM audio");
  // Pocket streams a placeholder RIFF/data length. Reconcile only its verified
  // canonical mono 24kHz PCM header for browser decodeAudioData.
  buf.writeUInt32LE(buf.length-8,4);buf.writeUInt32LE(buf.length-44,40);
  return buf;
}
export function validateReferenceUpdate(body){
  if(!body||typeof body!=="object"||Array.isArray(body)||body.confirm!==true||typeof body.expectedRevision!=="string"||body.expectedRevision.length>128||!["save","restore","engine","preset-activate","preset-delete"].includes(body.action))throw problem(400,"Invalid reference request");
  const fields=["action","expectedRevision","confirm"];
  if(body.action==="engine"){
    fields.push("engine","steps");
    if(!["pocket","omnivoice"].includes(body.engine)||!Number.isInteger(body.steps)||body.steps<8||body.steps>32)throw problem(400,"Invalid voice engine or synthesis steps (8–32)");
  }
  if(["preset-activate","preset-delete"].includes(body.action)){
    fields.push("presetId");
    if(typeof body.presetId!=="string"||!/^[0-9a-f]{32}$/.test(body.presetId))throw problem(400,"Invalid voice preset");
  }
  if(body.action==="save"){
    fields.push("transcript","filename","audioBase64","presetName");
    if(body.presetName!==undefined&&(typeof body.presetName!=="string"||body.presetName.trim().length<1||body.presetName.trim().length>64||/[\x00-\x1f]/.test(body.presetName)))throw problem(400,"Enter a voice preset name (1–64 characters)");
    if(typeof body.transcript!=="string"||body.transcript.length>MAX_TRANSCRIPT)throw problem(400,"Reference transcript must be at most 4000 characters");
    if(body.audioBase64!==undefined){
      if(typeof body.filename!=="string"||body.filename.length>128||!body.filename.toLowerCase().endsWith(".wav")||/[\\/\x00-\x1f]/.test(body.filename)||typeof body.audioBase64!=="string"||!body.audioBase64.length||body.audioBase64.length>8*1024*1024)throw problem(400,"Select a WAV file at most 6 MiB");
    }else if(body.filename!==undefined)throw problem(400,"A filename requires a WAV upload");
  }
  if(Object.keys(body).some(k=>!fields.includes(k)))throw problem(400,"Invalid reference request");
  return body;
}
function referenceMetadata(data){
  if(!data||typeof data.revision!=="string"||data.revision.length>128||typeof data.filename!=="string"||data.filename.length>128||typeof data.transcript!=="string"||data.transcript.length>MAX_TRANSCRIPT||typeof data.original!=="boolean"||!Number.isSafeInteger(data.sizeBytes)||data.sizeBytes<44||data.sizeBytes>MAX_REFERENCE_BYTES)throw problem(502,"Invalid local reference metadata");
  const result={revision:data.revision,filename:data.filename,transcript:data.transcript,sizeBytes:data.sizeBytes,original:data.original};
  if(data.engine!==undefined){
    if(!["pocket","omnivoice"].includes(data.engine)||typeof data.omniAvailable!=="boolean"||!Number.isInteger(data.steps)||data.steps<8||data.steps>32||![null,"pocket","omnivoice","pocket-fallback"].includes(data.lastEngine))throw problem(502,"Invalid voice engine metadata");
    Object.assign(result,{engine:data.engine,omniAvailable:data.omniAvailable,steps:data.steps,lastEngine:data.lastEngine});
  }
  if(data.presets!==undefined){
    const validId=id=>typeof id==="string"&&/^[0-9a-f]{32}$/.test(id);
    if(!Array.isArray(data.presets)||data.presets.length>20||data.presets.some(p=>!p||!validId(p.id)||typeof p.name!=="string"||!p.name.trim()||p.name.length>64||/[\x00-\x1f]/.test(p.name)||typeof p.filename!=="string"||p.filename.length>128)||new Set(data.presets.map(p=>p.id)).size!==data.presets.length||!(data.activePresetId===null||data.presets.some(p=>p.id===data.activePresetId)))throw problem(502,"Invalid voice preset metadata");
    result.presets=data.presets.map(({id,name,filename})=>({id,name,filename}));
    result.activePresetId=data.activePresetId;
  }
  return result;
}
// Relay diagnostics are a narrowly typed header, never arbitrary logs, text,
 // local paths or credentials. A legacy or invalid header does not break audio.
export function voiceMetricsFromHeader(raw, engine){
  if(typeof raw!=="string"||raw.length>1024)return null;
  try{
    const m=JSON.parse(raw);
    const duration=v=>Number.isInteger(v)&&v>=0&&v<=90000;
    const steps=v=>Number.isInteger(v)&&v>=8&&v<=32;
    if(!m||m.actualEngine!==engine||!["pocket","omnivoice"].includes(m.requestedEngine)||
       !duration(m.synthesisMs)||!duration(m.relayElapsedMs)||m.synthesisMs>m.relayElapsedMs)return null;
    if(m.requestedEngine==="omnivoice"&&(!steps(m.selectedSteps)||!(m.backend===null||/^Vulkan(?:[0-9]|1[0-5])$/.test(m.backend))))return null;
    if(engine==="omnivoice"&&(m.requestedEngine!=="omnivoice"||m.actualSteps!==m.selectedSteps))return null;
    if(engine==="pocket-fallback"&&(m.requestedEngine!=="omnivoice"||!duration(m.failedAttemptMs)||!["runtime-unavailable","missing-transcript","timeout","process-failed","invalid-audio","synthesis-failed"].includes(m.fallbackReason)))return null;
    if(engine==="pocket"&&m.requestedEngine!=="pocket")return null;
    return {requestedEngine:m.requestedEngine,selectedSteps:m.requestedEngine==="omnivoice"?m.selectedSteps:null,
      actualEngine:engine,actualSteps:engine==="omnivoice"?m.actualSteps:null,backend:m.requestedEngine==="omnivoice"?m.backend:null,
      synthesisMs:m.synthesisMs,relayElapsedMs:m.relayElapsedMs,...(engine==="pocket-fallback"?{fallbackReason:m.fallbackReason,failedAttemptMs:m.failedAttemptMs}:{})};
  }catch{return null;}
}
export function createVoiceProxy({url,token,fetcher=fetch}={}){
  const configured=!!url&&!!token;
  let active=false;
  async function referenceRequest(path,{body,signal,limit=98304,timeout=8000}={}){
    if(!configured)throw problem(503,"Local voice is not configured");
    let reader;
    try{
      const deadline=AbortSignal.timeout(timeout);
      const response=await fetcher(url+path,{method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,...(body?{"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined,redirect:"error",signal:signal?AbortSignal.any([signal,deadline]):deadline});
      if(response.status===404)throw problem(503,"Update the Mikan OS voice relay to manage references");
      if(response.status===400&&(body?.presetName!==undefined||body?.action?.startsWith("preset-")))throw problem(400,"Check the preset name, library limit (20), and active voice.");
      if(response.status===400&&body?.action==="engine")throw problem(400,"Check OmniVoice installation, the reference transcript, and step range (8–32)");
      if(response.status===400)throw problem(400,"Use a 3–30 second 16-bit PCM WAV, at most 6 MiB, and a transcript under 4000 characters");
      if(response.status===409)throw problem(409,"Voice busy or reference changed. Refresh and retry");
      if(!response.ok||!response.body)throw problem(502,body?.action==="engine"?"Voice engine test failed. Refresh to verify the previous selection.":body?"Reference activation failed. Refresh to check the active voice":"Local reference unavailable");
      const expected=path==="/reference/audio"?"audio/wav":"application/json";
      if(!(response.headers.get("content-type")||"").toLowerCase().startsWith(expected))throw problem(502,"Invalid reference response");
      if(Number(response.headers.get("content-length")||0)>limit)throw problem(502,"Reference response exceeded limit");
      reader=response.body.getReader();const chunks=[];let bytes=0;
      while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit)throw problem(502,"Reference response exceeded limit");chunks.push(Buffer.from(value));}
      return Buffer.concat(chunks,bytes);
    }catch(error){if(error?.status)throw error;throw problem(502,body?"Reference update interrupted. Refresh to check the active voice":"Local reference unavailable");}
    finally{await reader?.cancel().catch(()=>{});}
  }
  return {configured,
    async reference(signal){return referenceMetadata(JSON.parse((await referenceRequest("/reference",{signal})).toString("utf8")));},
    async referenceAudio(signal){
      const audio=await referenceRequest("/reference/audio",{signal,limit:MAX_REFERENCE_BYTES});
      if(audio.length<44||audio.toString("ascii",0,4)!=="RIFF"||audio.toString("ascii",8,12)!=="WAVE")throw problem(502,"Invalid reference WAV");
      return audio;
    },
    async saveReference(body,signal){
      validateReferenceUpdate(body);
      if(active)throw problem(409,"Local voice is busy");
      active=true;
      try{return referenceMetadata(JSON.parse((await referenceRequest("/reference",{body,signal,timeout:85000})).toString("utf8")));}
      finally{active=false;}
    },
    async speak(text,signal){
    if(!configured)throw problem(503,"Local voice is not configured");
    if(typeof text!=="string"||!text.trim()||text.length>MAX_VOICE_TEXT)throw problem(400,"Voice text must contain 1–420 characters");
    if(active)throw problem(409,"Local voice is busy");
    active=true;let reader;
    try{
      const requestSignal=signal?AbortSignal.any([signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000);
      const response=await fetcher(url+"/speak",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({text}),redirect:"error",signal:requestSignal});
      if(!response.ok||!response.body||!/^audio\/wav(?:\s*;|$)/i.test(response.headers.get("content-type")||""))throw problem(502,"Local voice service unavailable");
      const size=Number(response.headers.get("content-length")||0);if(size>MAX_VOICE_BYTES)throw problem(502,"Voice audio exceeded limit");
      reader=response.body.getReader();const chunks=[];let bytes=0;
      while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_VOICE_BYTES)throw problem(502,"Voice audio exceeded limit");chunks.push(Buffer.from(value));}
      const audio=normalizePocketWav(Buffer.concat(chunks,bytes));
      const engine=response.headers.get("x-mikan-voice-engine");
      if(["pocket","omnivoice","pocket-fallback"].includes(engine)){
        Object.defineProperty(audio,"voiceEngine",{value:engine});
        const metrics=voiceMetricsFromHeader(response.headers.get("x-mikan-voice-metrics"),engine);
        if(metrics)Object.defineProperty(audio,"voiceMetrics",{value:metrics});
      }
      return audio;
    }catch(e){if(e?.status)throw e;throw problem(502,"Local voice service interrupted or unavailable");}
    finally{await reader?.cancel().catch(()=>{});active=false;}
  }};
}
