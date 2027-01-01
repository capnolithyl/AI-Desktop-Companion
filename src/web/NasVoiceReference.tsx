import {useEffect,useRef,useState} from "react";
import {NasClient,type NasVoiceReference,type NasVoiceReferenceUpdate} from "./nas-client";
import {RefreshCw,Play,Upload,Save} from "lucide-react";

function readWav(file:File):Promise<string>{
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onerror=()=>reject(Error("Could not read the selected WAV."));
    reader.onload=()=>{const value=String(reader.result);const comma=value.indexOf(",");if(comma<0)reject(Error("Could not read the selected WAV."));else resolve(value.slice(comma+1));};
    reader.readAsDataURL(file);
  });
}
export function NasVoiceReferenceSettings({client,available,busy,playing,onPlay,onStop}:{client:NasClient;available:boolean;busy:boolean;playing:boolean;onPlay:(file?:File)=>void;onStop:()=>void}){
  const [meta,setMeta]=useState<NasVoiceReference|null>(null);
  const [transcript,setTranscript]=useState("");
  const [engine,setEngine]=useState<"pocket"|"omnivoice">("pocket");
  const [steps,setSteps]=useState(16);
  const [file,setFile]=useState<File|null>(null);
  const [loading,setLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const input=useRef<HTMLInputElement>(null);
  const request=useRef<AbortController|null>(null);
  const accept=(value:NasVoiceReference)=>{setMeta(value);setTranscript(value.transcript);setEngine(value.engine??"pocket");setSteps(value.steps??16);setFile(null);if(input.current)input.current.value="";};
  const load=async()=>{
    if(!available)return;
    request.current?.abort();const controller=new AbortController();request.current=controller;
    setLoading(true);setError("");setMessage("");
    try{const value=await client.voiceReference(controller.signal);if(!controller.signal.aborted)accept(value);}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Reference unavailable");}
    finally{if(!controller.signal.aborted)setLoading(false);}
  };
  useEffect(()=>{void load();return()=>request.current?.abort();},[client,available]);
  const choose=(sample:File|null)=>{
    setMessage("");setError("");if(!sample){setFile(null);return;}
    if(!sample.name.toLowerCase().endsWith(".wav")||sample.size>6*1024*1024||sample.size<44){setError("Choose a WAV file, at most 6 MiB.");if(input.current)input.current.value="";setFile(null);return;}
    setFile(sample);setTranscript("");
  };
  const save=async(restore=false)=>{
    if(!meta||saving||busy)return;
    onStop();request.current?.abort();const controller=new AbortController();request.current=controller;
    setSaving(true);setError("");setMessage("");
    try{
      const update:NasVoiceReferenceUpdate={action:restore?"restore":"save",expectedRevision:meta.revision,confirm:true};
      if(!restore){
        update.transcript=transcript;
        if(file){update.filename=file.name;update.audioBase64=await readWav(file);}
      }
      controller.signal.throwIfAborted();
      const value=await client.saveVoiceReference(update,controller.signal);
      if(!controller.signal.aborted){accept(value);setMessage(restore?"Original reference restored.":file?"New voice reference activated.":"Transcript saved.");}
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Reference update failed. Refresh to check the active voice.");}
    finally{if(!controller.signal.aborted)setSaving(false);}
  };
  const saveEngine=async()=>{
    if(!meta||saving||busy)return;
    onStop();request.current?.abort();const controller=new AbortController();request.current=controller;
    setSaving(true);setError("");setMessage("");
    try{
      const value=await client.saveVoiceReference({action:"engine",expectedRevision:meta.revision,confirm:true,engine,steps},controller.signal);
      if(!controller.signal.aborted){accept(value);setMessage("Voice engine saved.");}
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Voice engine update failed.");}
    finally{if(!controller.signal.aborted)setSaving(false);}
  };
  const disabled=!available||loading||saving||busy;
  return <section className="control-form-section">
    <div className="settings-section-title">Voice reference</div>
    <p>Your reference recording and its exact spoken words. Stored privately on Mikan OS, not in chat or shared memory.</p>
    <button type="button" className="secondary-action" disabled={disabled} onClick={()=>void load()}><RefreshCw size={15}/> {loading?"Loading…":"Refresh reference"}</button>
    {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
    {meta&&<>
      {meta.engine!==undefined&&<>
        <label className="setting-field">Voice engine<select value={engine} disabled={disabled} onChange={event=>setEngine(event.target.value as "pocket"|"omnivoice")}><option value="pocket">Pocket TTS (CPU)</option><option value="omnivoice" disabled={!meta.omniAvailable}>OmniVoice (Vulkan GPU)</option></select><small>{meta.omniAvailable?"OmniVoice runs on demand and automatically falls back to Pocket if synthesis fails.":"OmniVoice is not installed on the local voice relay."}</small></label>
        <label className="setting-field">OmniVoice synthesis steps<input type="number" min={8} max={32} step={1} value={Number.isFinite(steps)?steps:""} disabled={disabled} onChange={event=>setSteps(event.target.valueAsNumber)}/><small>8–32 steps. Higher values can improve quality but take longer. Recommended: 16.</small></label>
        <button type="button" className="secondary-action" disabled={disabled||!Number.isInteger(steps)||steps<8||steps>32||(engine===meta.engine&&steps===meta.steps)||!!file||transcript!==meta.transcript||(engine==="omnivoice"&&(!meta.omniAvailable||!meta.transcript.trim()))} onClick={()=>void saveEngine()}><Save size={15}/> {saving?"Testing…":"Save voice engine"}</button>
        {meta.lastEngine&&<small>Last speech: {meta.lastEngine==="omnivoice"?"OmniVoice (Vulkan)":meta.lastEngine==="pocket-fallback"?"Pocket TTS (fallback)":"Pocket TTS (CPU)"}</small>}
      </>}
      {meta.engine===undefined&&<small>Update the Mikan OS relay to select other voice engines.</small>}
      <div className="setting-field"><span>Saved reference</span><strong style={{overflowWrap:"anywhere"}}>{meta.filename}</strong><small>{(meta.sizeBytes/1024/1024).toFixed(2)} MiB · {meta.original?"Original voice":"Custom voice"}</small></div>
      <button type="button" className="secondary-action" disabled={disabled||playing} onClick={()=>onPlay()}><Play size={15}/> Play saved reference</button>
      <label className="setting-field">Choose replacement WAV<input ref={input} type="file" accept=".wav,audio/wav,audio/x-wav" disabled={disabled} onChange={event=>choose(event.target.files?.[0]??null)}/><small>16-bit PCM, 3–30 seconds, mono or stereo, up to 6 MiB. The old voice stays active until the replacement passes a synthesis test.</small></label>
      {file&&<div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><button type="button" className="secondary-action" disabled={disabled||playing} onClick={()=>onPlay(file)}><Play size={15}/> Play selected WAV</button><button type="button" className="secondary-action" disabled={disabled} onClick={()=>{setFile(null);setTranscript(meta.transcript);if(input.current)input.current.value="";}}>Discard selection</button></div>}
      <label className="setting-field">Reference transcript<textarea rows={5} maxLength={4000} value={transcript} disabled={disabled} onChange={event=>setTranscript(event.target.value)} placeholder="Enter the exact words spoken in the recording."/><small>Optional for Pocket TTS, required for OmniVoice. Save the exact spoken words before selecting OmniVoice.</small></label>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        <button type="button" className="secondary-action" disabled={disabled||(!file&&transcript===meta.transcript)} onClick={()=>void save()}>{file?<Upload size={15}/>:<Save size={15}/>} {saving?"Saving…":file?"Save & activate voice":"Save transcript"}</button>
        {!meta.original&&<button type="button" className="secondary-action" disabled={disabled} onClick={()=>{if(window.confirm("Restore the original Mikan voice recording and transcript?"))void save(true);}}>Restore original voice</button>}
      </div>
    </>}
  </section>;
}
