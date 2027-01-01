// An operator-configured private speech relay. No model/tool prompts, owner
// files, voice IDs or arbitrary destinations accepted from the browser.
import {isIP} from "node:net";
export const MAX_VOICE_TEXT=420,MAX_VOICE_BYTES=2*1024*1024;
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
export function createVoiceProxy({url,token,fetcher=fetch}={}){
  const configured=!!url&&!!token;
  let active=false;
  return {configured,async speak(text,signal){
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
      return normalizePocketWav(Buffer.concat(chunks,bytes));
    }catch(e){if(e?.status)throw e;throw problem(502,"Local voice service interrupted or unavailable");}
    finally{await reader?.cancel().catch(()=>{});active=false;}
  }};
}
