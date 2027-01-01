import type {VoiceChatContext} from "./nas-voice";
import {NasVoiceReferenceSettings} from "./NasVoiceReference";
import {NasAudioOutput,NasSpeechQueue,NasLiveSpeechFeed,VOICE_ENABLED_KEY} from "./nas-voice";
import {modelChoiceKey} from "./nas-model-catalog";
import {chatRecoveryPhase,retryChatAttempt,type ChatAttempt,type ChatRecoveryPhase} from "./nas-chat-attempt";
import {NasModelPicker} from "./NasModelPicker";
import {useState,useRef,useEffect,useMemo,type FormEvent,type ChangeEvent,type CSSProperties} from "react";
import {ArrowLeft,Cat,Brain,Shirt,WandSparkles,Settings2,PawPrint,Sparkles,History,UserRound,Download,Upload,Plug2,Lock,LoaderCircle,Check,Copy,X,AlertTriangle,RefreshCw,Cpu,Globe,BookOpen,Square,Volume2,VolumeX} from "lucide-react";
import {DefaultCompanionShell} from "../DefaultCompanionShell";
import {NasMobileShell,NasMobileNav,useNasMobile,type MobileView} from "./NasMobileShell";
import {WorkspaceAvatarRays,WorkspacePawSeal,WorkspaceSendPaw} from "../WorkspaceDecor";
import {ChatMarkdown} from "../components/ChatMarkdown";
import {PersonalityPresets,PersonalitySliders} from "../PersonalityControls";
import {PersonaCommunicationFields} from "../PersonaCommunicationFields";
import {IkiAvatar} from "../IkiAvatar";
import {defaultRigUrl,defaultOutfitName,shippedOutfits,shippedOutfitById} from "../bundled-iki-outfits";
import {AVATAR_BACKGROUNDS} from "../avatar-background";
import {PortraitContextMenu,type PortraitMenuItem} from "../PortraitContextMenu";
import {reactionFromReply,type AvatarReaction,type AvatarReactionKind} from "../avatar-reactions";
import {DEFAULT_COMPANION_PROFILE,importCompanionProfile,exportCompanionProfile,type CompanionProfile} from "../companion-profile";
import {NasClient,type NasMessage,type NasTtsEvent,type NasChat,type LibrarySnapshot,type NasStatus,type PrivateSearchApproval,type LearningStatus,type LearningSettings,type LearningEvent} from "./nas-client";
import {MemoryPanel} from "../MemoryPanel";
import {NasLearningReviews} from "./NasLearningReviews";
import {NasUpdates} from "./NasUpdates";
import {NasResearch} from "./NasResearch";
import {NasKnowledge} from "./NasKnowledge";
import {NasDungeonProposals} from "./NasDungeonProposals";
import {NasCodingLab} from "./NasCodingLab";
import {NasBrainLab} from "./NasBrainLab";
import {NasHindsight} from "./NasHindsight";
import {MemorySection,MemoryDisclosure,MemoryToggle} from "./NasMemoryUI";
import {NasHindsightLibrary} from "./NasHindsightLibrary";
import {NasTiming} from "./NasTiming";
import {NasRetrieval} from "./NasRetrieval";
import {NasModels,NasTokenUsage} from "./NasModels";
import {NasPerformance} from "./NasPerformance";
import type {NasModels as ModelSettings,CloudProvider,ReasoningEffort} from "./nas-client";
import {NasSentinel} from "./NasSentinel";
import {memoryNotice} from "./memory-notifications";
import {nasActivity} from "./nas-activity";
import {saveNasJson} from "./nas-json-export";
const portrait=new URL("../../assets/iki/mikan-chat-avatar.webp",import.meta.url).href;
const referencePortrait=new URL("../../assets/iki/mikan-reference.png",import.meta.url).href;
const KEY="mikan-nas-key";
const CHAT_FONT_KEY="mikan-nas-chat-font-size";
const CHAT_FONT_SIZES=[14,16,18,20,22,24];
function readChatFontSize(){try{const size=Number(localStorage.getItem(CHAT_FONT_KEY));return CHAT_FONT_SIZES.includes(size)?size:16;}catch{return 16;}}
const CLIENT_BUILD=__MIKAN_NAS_BUILD__;
type Page="control"|"chat"|"voice"|"personality"|"appearance"|"memory"|"history"|"capabilities"|"models"|"performance"|"research"|"knowledge"|"dungeon-proposals"|"brain-lab"|"coding-lab"|"hindsight"|"updates"|"log";
const tabs=[
  {id:"personality",label:"Personality",icon:WandSparkles},
  {id:"appearance",label:"Appearance",icon:Shirt},
  {id:"voice",label:"Voice output",icon:Volume2},
  {id:"memory",label:"Memory & chats",icon:Brain},
  {id:"history",label:"Chat history",icon:History},
  {id:"capabilities",label:"Capabilities",icon:Plug2},
  {id:"models",label:"Models & providers",icon:Cpu},
  {id:"performance",label:"Inference performance",icon:History},
  {id:"research",label:"Web research",icon:Globe},
  {id:"knowledge",label:"Knowledge & Notion",icon:BookOpen},
  {id:"dungeon-proposals",label:"Dungeon proposals",icon:BookOpen},
  {id:"brain-lab",label:"Brain Lab 2.0",icon:Brain},
  {id:"coding-lab",label:"Coding Lab",icon:Cpu},
  {id:"hindsight",label:"Memory engine & dreaming",icon:Brain},
  {id:"updates",label:"Software Updates",icon:RefreshCw}
] as const;
const controlDescriptions:Record<typeof tabs[number]["id"],string>={personality:"Presets, traits & communication",appearance:"Chat text, outfits, avatar & background",voice:"Mikan’s local voice and playback",memory:"Browse and manage memories",history:"Continue earlier conversations",capabilities:"Available features & connections",models:"Models, API keys & token usage",performance:"Latency & reliability",research:"Search and reading tools",knowledge:"Reference documents & cache","dungeon-proposals":"Review private Markdown drafts","brain-lab":"Replay prompts through live chat","coding-lab":"Isolated Blood experiments & review",hindsight:"Memory capture & reflection",updates:"Builds, channels & backups"};
function downloadProfile(profile:CompanionProfile){
  const url=URL.createObjectURL(new Blob([JSON.stringify(exportCompanionProfile(profile),null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="mikan-companion-profile.json";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function openLink(href:string){try{const url=new URL(href);if(["https:","http:"].includes(url.protocol))window.open(url.href,"_blank","noopener,noreferrer");}catch{/* Reject invalid URLs. */}}
function newMessageId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,"0")).join("");}
async function copyMessageText(text:string){
  if(navigator.clipboard?.writeText){
    try{await navigator.clipboard.writeText(text);return;}catch{/* Some embedded browsers restrict the Clipboard API. */}
  }
  const field=document.createElement("textarea");field.value=text;field.readOnly=true;
  Object.assign(field.style,{position:"fixed",left:"0",top:"0",opacity:"0",pointerEvents:"none"});
  document.body.appendChild(field);
  const focused=document.activeElement;
  try{field.select();field.setSelectionRange(0,field.value.length);if(!document.execCommand("copy"))throw new Error("Could not copy this message.");}
  finally{field.remove();if(focused instanceof HTMLElement)focused.focus({preventScroll:true});}
}
function Bubble({message,latest,busy,onCopyError}:{message:NasMessage;latest:boolean;busy:boolean;onCopyError:(error:unknown)=>void}){
  const assistant=message.role==="assistant";
  const pending=assistant&&message.id.startsWith("nas-pending-");
  const [copied,setCopied]=useState(false);
  useEffect(()=>{if(!copied)return;const timer=window.setTimeout(()=>setCopied(false),1600);return()=>window.clearTimeout(timer);},[copied]);
  const copy=async()=>{try{await copyMessageText(message.content);setCopied(true);}catch(error){onCopyError(error);}};
  const timestamp=message.createdAt<1e12?message.createdAt*1000:message.createdAt;
  const date=new Date(timestamp);
  return <article className={"workspace-message "+message.role}>
    {assistant&&latest&&<WorkspaceAvatarRays/>}
    <span className="workspace-message-avatar" aria-hidden="true">{assistant?<img className="workspace-chat-portrait" src={portrait} alt="" width={58} height={58} draggable={false}/>:<UserRound size={19}/>}</span>
    <div className="workspace-message-body"><div className="workspace-message-author"><strong>{assistant?"Mikan ♡":"You"}</strong></div>
      <div className="workspace-message-bubble"><svg className="workspace-bubble-tail" viewBox="0 0 18 22" aria-hidden="true"><path d="M18 2 H13 Q11 8 2 8 Q8 12 13 20 H18Z" fill="var(--bubble-tail)"/><path d="M13 2 Q11 8 2 8 Q8 12 13 20" fill="none" stroke="var(--bubble-edge)" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
      <div className="workspace-bubble-content"><ChatMarkdown text={message.content||(pending&&busy?"Thinking…":"")} onOpenLink={openLink}/>{assistant&&message.content.length>=120&&<WorkspacePawSeal/>}</div>
      {assistant&&!pending&&<NasRetrieval inference={message.inference} onOpenLink={openLink}/>}
      <div className="workspace-bubble-footer">{assistant&&message.inference?.errorCode==="cancelled"&&<span className="nas-interrupted-label">Stopped · partial reply</span>}{!!message.content&&!pending&&<button type="button" className="nas-message-copy" onClick={()=>void copy()} title={copied?"Copied":"Copy message text"} aria-label={copied?"Message copied":"Copy message text"}>{copied?<Check size={16}/>:<Copy size={16}/>}</button>}{!assistant&&message.privateSearchOffered===true&&<span role="img" aria-label="Public search offered for this message; separate approval required" title="Public search offered for this message; separate approval required" style={{display:"inline-flex",alignItems:"center"}}><Globe size={14} aria-hidden="true"/></span>}<time dateTime={date.toISOString()}>{date.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</time></div></div>
    </div>
  </article>;
}

function TtsDetails({events}:{events:NasTtsEvent[]}){
  if(!events.length)return null;
  const ms=(value?:number)=>value==null?"Not reported":(value/1000).toFixed(2)+"s";
  const label=(e:NasTtsEvent)=>e.actualEngine==="omnivoice"?"OmniVoice":e.actualEngine==="pocket-fallback"?"Pocket fallback":e.actualEngine==="pocket"?"Pocket TTS":"Engine not reported";
  const audioMs=events.reduce((n,e)=>n+(e.audioDurationMs??0),0);
  const count=events.at(-1)?.chunkCount;
  return <MemoryDisclosure title="TTS details" description={events.length+(count!=null?" of "+count:"")+" chunks · "+ms(audioMs)+" synthesized audio"} icon={<Volume2 size={16}/>}>
    {events.map(e=><div key={e.chunkIndex} className="nas-mem-card">
      <strong>Chunk {e.chunkIndex+1}{e.chunkCount!=null?" / "+e.chunkCount:""} · {e.status}</strong>
      {e.duringGeneration&&<small>Synthesis started while Qwen was generating (provisional text)</small>}
      {e.status==="synthesized"?<>
        <p>{label(e)}{e.actualSteps!=null?" · "+e.actualSteps+" steps":""}{e.backend?" · "+(e.actualEngine==="pocket-fallback"?"attempted ":"")+e.backend:""}</p>
        <small>Generation: {ms(e.synthesisMs)} · Audio: {ms(e.audioDurationMs)} · NAS: {ms(e.nasElapsedMs)}</small>
        {e.realTimeFactor!=null&&<small>RTF {e.realTimeFactor.toFixed(3)} · Relay: {ms(e.relayElapsedMs)}</small>}
        {e.fallbackReason&&<small>Fallback: {e.fallbackReason} · Failed attempt: {ms(e.failedAttemptMs)}{e.selectedSteps!=null?" · Requested "+e.selectedSteps+" steps":""}</small>}
      </>:<small>{e.errorCode??e.status} · NAS: {ms(e.nasElapsedMs)}</small>}
    </div>)}
  </MemoryDisclosure>;
}
export function NasApp(){
  const mobile=useNasMobile();
  const Shell=mobile?NasMobileShell:DefaultCompanionShell;
  const [key,setKey]=useState(()=>sessionStorage.getItem(KEY)||"");
  const [token,setToken]=useState("");
  const [authenticated,setAuthenticated]=useState(false);
  const [connecting,setConnecting]=useState(false);
  const [status,setStatus]=useState<NasStatus|null>(null);
  const [profile,setProfile]=useState<CompanionProfile>(DEFAULT_COMPANION_PROFILE);
  const [draft,setDraft]=useState<CompanionProfile>(DEFAULT_COMPANION_PROFILE);
  const [chatFontSize,setChatFontSize]=useState(readChatFontSize);
  const changeChatFontSize=(size:number)=>{if(!CHAT_FONT_SIZES.includes(size))return;setChatFontSize(size);try{localStorage.setItem(CHAT_FONT_KEY,String(size));}catch{/* Keep the current preference for this session. */}};
  const [chats,setChats]=useState<NasChat[]>([]);
  const [messages,setMessages]=useState<NasMessage[]>([]);
  const [failedAttempt,setFailedAttempt]=useState<ChatAttempt|null>(null);
  const [recovery,setRecovery]=useState<{conversationId:string;messageId:string;phase:ChatRecoveryPhase|"checking"|"offline"}|null>(null);
  const [active,setActive]=useState<string|null>(null);
  const [input,setInput]=useState("");
  const [busy,setBusy]=useState(false);
  const [allowPrivateSearch,setAllowPrivateSearch]=useState(false);
  const [privateSearchApproval,setPrivateSearchApproval]=useState<PrivateSearchApproval|null>(null);
  const [decidingSearch,setDecidingSearch]=useState(false);
  const [saving,setSaving]=useState(false);
  const [page,setPage]=useState<Page>("chat");
  const [mobileView,setMobileView]=useState<MobileView>("chat");
  const [settingsReturn,setSettingsReturn]=useState<"chat"|"control">("chat");
  const [notice,setNotice]=useState("");
  const [memoryToast,setMemoryToast]=useState<{key:number;message:string;warning:boolean}|null>(null);
  const [versionCopied,setVersionCopied]=useState(false);
  const [exporting,setExporting]=useState(false);
  const toastSerial=useRef(0);
  const eventCursor=useRef<number|undefined>(undefined);
  const [activity,setActivity]=useState<{conversationId:string;events:LearningEvent[]}|null>(null);
  const [activityError,setActivityError]=useState("");
  const [eventError,setEventError]=useState("");
  const [learning,setLearning]=useState<LearningStatus|null>(null);
  const [library,setLibrary]=useState<LibrarySnapshot>({facts:[],characterFacts:[],interests:[],sessionSummaries:[]});
  const [rigError,setRigError]=useState("");
  const [reaction,setReaction]=useState<AvatarReaction|null>(null);
  const [menu,setMenu]=useState<{x:number;y:number}|null>(null);
  const serial=useRef(0);
  const inFlight=useRef(false);
  const chatAbort=useRef<AbortController|null>(null);
  const [stopping,setStopping]=useState(false);
  const client=useMemo(()=>new NasClient(key),[key]);
  const [voiceOn,setVoiceOn]=useState(()=>{try{return localStorage.getItem(VOICE_ENABLED_KEY)==="1";}catch{return false;}});
  const voiceEnabled=useRef(voiceOn);
  const [liveVoice,setLiveVoice]=useState(()=>{try{return localStorage.getItem("mikan-nas-live-voice")!=="off";}catch{return true;}});
  const [speaking,setSpeaking]=useState(false);
  const [voiceNotice,setVoiceNotice]=useState("");
  const [voiceLog,setVoiceLog]=useState<{conversationId:string;events:NasTtsEvent[]}|null>(null);
  const [voiceLogError,setVoiceLogError]=useState("");
  useEffect(()=>{
    if(page!=="log"||!active)return;
    const controller=new AbortController();
    const id=active;setVoiceLogError("");
    void client.voiceDiagnostics(id,controller.signal).then(result=>{
      if(!controller.signal.aborted)setVoiceLog({conversationId:id,events:result.ttsEvents});
    }).catch(()=>{if(!controller.signal.aborted)setVoiceLogError("Voice diagnostics unavailable. Try reopening the log.");});
    return()=>controller.abort();
  },[client,page,active,speaking,busy]);
  const audio=useMemo(()=>new NasAudioOutput(),[]);
  const speech=useMemo(()=>new NasSpeechQueue((text,signal,context)=>client.speak(text,signal,engine=>{if(!signal.aborted&&engine==="pocket-fallback")setVoiceNotice("OmniVoice unavailable; using Pocket TTS for this reply.");},context),(wav,signal)=>audio.play(wav,signal)),[client,audio]);
  const voiceGeneration=useRef(0);
  const referenceAbort=useRef<AbortController|null>(null);
  const stopSpeech=()=>{voiceGeneration.current++;referenceAbort.current?.abort();referenceAbort.current=null;speech.stop();setSpeaking(false);};
  const playSpeech=async(text:string,context?:VoiceChatContext,offset=0)=>{
    const generation=++voiceGeneration.current;
    setVoiceNotice("");setSpeaking(true);
    try{await speech.speak(text,context,offset);}
    catch(error){if(generation===voiceGeneration.current)setVoiceNotice(error instanceof Error?error.message:"Mikan's local voice is unavailable.");}
    finally{if(generation===voiceGeneration.current)setSpeaking(false);}
  };
  const playReference=async(file?:File)=>{
    stopSpeech();const generation=voiceGeneration.current;
    const controller=new AbortController();referenceAbort.current=controller;
    setSpeaking(true);setVoiceNotice("");
    try{
      await audio.unlock();
      const wav=file?await file.arrayBuffer():await client.voiceReferenceAudio(controller.signal);
      controller.signal.throwIfAborted();await audio.play(wav,controller.signal);
    }catch(error){if(!controller.signal.aborted&&generation===voiceGeneration.current)setVoiceNotice(error instanceof Error?error.message:"Could not play reference.");}
    finally{if(generation===voiceGeneration.current){referenceAbort.current=null;setSpeaking(false);}}
  };
  const toggleVoice=()=>{
    if(!status?.voiceAvailable)return;
    const next=!voiceEnabled.current;voiceEnabled.current=next;setVoiceOn(next);
    try{localStorage.setItem(VOICE_ENABLED_KEY,next?"1":"0");}catch{/* session only */}
    if(next){setVoiceNotice("");void audio.unlock().catch(()=>setVoiceNotice("Tap Voice output again to allow audio playback."));}
    else stopSpeech();
  };
  const testVoice=async()=>{
    if(!status?.voiceAvailable)return;
    stopSpeech();const generation=voiceGeneration.current;try{await audio.unlock();if(generation===voiceGeneration.current)await playSpeech("Hey there! Mikan here. How do I sound?");}
    catch{setVoiceNotice("Your browser couldn't start audio playback.");}
  };
  useEffect(()=>{
    const hidden=()=>{if(document.visibilityState==="hidden"){voiceGeneration.current++;referenceAbort.current?.abort();referenceAbort.current=null;speech.stop();setSpeaking(false);}};
    document.addEventListener("visibilitychange",hidden);
    return()=>{document.removeEventListener("visibilitychange",hidden);voiceGeneration.current++;referenceAbort.current?.abort();speech.stop();};
  },[speech]);

  const file=useRef<HTMLInputElement>(null);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    if(!key)return;
    let valid=true;setConnecting(true);setNotice("");
    void (async()=>{
      try{
        const [info,stored,list]=await Promise.all([client.status(),client.profile(),client.chats()]);
        if(!valid)return;
        let selected=list.find(c=>c.id===localStorage.getItem("mikan-nas-chat"))??list[0];
        if(!selected)selected=await client.createChat();
        const history=await client.messages(selected.id);
        // Establish the cursor before the chat can send its first message.
        const baseline=await client.learningEvents().catch(()=>null);
        if(!valid)return;
        eventCursor.current=baseline?.cursor;
        setEventError(baseline?"":"Memory notifications are unavailable; check the NAS build.");
        setStatus(info);setProfile(stored);setDraft(stored);setChats(list.length?list:[selected]);setActive(selected.id);setMessages(history);
        localStorage.setItem("mikan-nas-chat",selected.id);sessionStorage.setItem(KEY,key);setAuthenticated(true);
      }catch(error){if(valid){setAuthenticated(false);sessionStorage.removeItem(KEY);setNotice(String(error instanceof Error?error.message:error));}}
      finally{if(valid)setConnecting(false);}
    })();
    return()=>{valid=false;};
  },[key,client]);
  useEffect(()=>{setRigError("");},[profile.outfitId,profile.avatarDisplay]);
  useEffect(()=>{
    if(!memoryToast)return;
    const timer=window.setTimeout(()=>setMemoryToast(null),12000);
    return ()=>window.clearTimeout(timer);
  },[memoryToast]);
  useEffect(()=>{
    if(!versionCopied)return;
    const timer=window.setTimeout(()=>setVersionCopied(false),2500);
    return ()=>window.clearTimeout(timer);
  },[versionCopied]);
  useEffect(()=>{
    if(!authenticated)return;
    let cancelled=false,polling=false;
    const poll=async()=>{
      if(polling||cancelled)return;polling=true;
      try{
        const result=await client.learningEvents(eventCursor.current);
        if(cancelled)return;
        eventCursor.current=result.cursor;setEventError("");
        const notification=memoryNotice(result.items);
        if(notification)setMemoryToast({key:++toastSerial.current,...notification});
        if(result.items.some(e=>e.kind==="outcome"||e.kind==="failed")){
          const [snapshot,learn]=await Promise.all([client.library(),client.learning()]);
          if(!cancelled){setLibrary(snapshot);setLearning(learn);}
        }
      }catch{if(!cancelled)setEventError("Memory notifications disconnected. Retrying…");}
      finally{polling=false;}
    };
    void poll();const timer=window.setInterval(()=>void poll(),3000);
    const resume=()=>{if(document.visibilityState==="visible")void poll();};
    document.addEventListener("visibilitychange",resume);
    return ()=>{cancelled=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",resume);};
  },[authenticated,client]);
  // Historical conversation activity is independent of the toast cursor.
  useEffect(()=>{
    if(!authenticated||!active)return;
    let cancelled=false,polling=false;
    setActivity(null);setActivityError("");
    const poll=async()=>{
      if(polling||cancelled)return;polling=true;
      try{
        const result=await client.learningDiagnostics(active);
        if(!cancelled){setActivity({conversationId:active,events:result.events});setActivityError("");}
      }catch{if(!cancelled)setActivityError("Activity log disconnected. Retrying…");}
      finally{polling=false;}
    };
    void poll();const timer=window.setInterval(()=>void poll(),3000);
    const resume=()=>{if(document.visibilityState==="visible")void poll();};
    document.addEventListener("visibilitychange",resume);
    return ()=>{cancelled=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",resume);};
  },[authenticated,client,active]);
  const lock=()=>{if(busy||saving)return;stopSpeech();setAuthenticated(false);setKey("");setToken("");sessionStorage.removeItem(KEY);setMessages([]);setFailedAttempt(null);setChats([]);setLibrary({facts:[],characterFacts:[],interests:[],sessionSummaries:[]});setLearning(null);setMemoryToast(null);setActivity(null);setActivityError("");setEventError("");eventCursor.current=undefined;setActive(null);setPage("chat");setMobileView("chat");setSettingsReturn("chat");setMenu(null);setNotice("");};
  useEffect(()=>{
    if(!authenticated)return;
    let cancelled=false;
    const check=async()=>{try{const live=await client.status();if(!cancelled)setStatus(live);}catch{/* Server may be restarting. */}};
    const timer=window.setInterval(()=>void check(),30000);
    const resume=()=>{if(document.visibilityState==="visible")void check();};
    document.addEventListener("visibilitychange",resume);
    return ()=>{cancelled=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",resume);};
  },[authenticated,client]);
  useEffect(()=>{
    if(!authenticated)return;
    let closed=false,running=false;
    const poll=async()=>{if(closed||running)return;running=true;try{const ops=await client.operations();if(!closed)setStatus(old=>old?{...old,...ops}:old);}catch{/* Older backend or transient network failure. */}finally{running=false;}};
    void poll();const timer=window.setInterval(()=>void poll(),3000);
    const resume=()=>{if(document.visibilityState==="visible")void poll();};
    document.addEventListener("visibilitychange",resume);
    return()=>{closed=true;window.clearInterval(timer);document.removeEventListener("visibilitychange",resume);};
  },[authenticated,client]);
  const versionMismatch=!!status&&(!status.build||CLIENT_BUILD.commit!==status.build.commit||CLIENT_BUILD.backendHash!==status.build.actualBackendHash);
  const copyVersion=async()=>{try{const live=await client.status();setStatus(live);await navigator.clipboard.writeText(JSON.stringify({service:"nas",browser:CLIENT_BUILD,server:live.build??null},null,2));setVersionCopied(true);}catch(error){setNotice(error instanceof Error?error.message:String(error));}};
  const report=(error:unknown)=>setNotice(error instanceof Error?error.message:String(error));
  const chatDebug=async(id:string)=>({...await client.chatExport(id),browserBuild:CLIENT_BUILD});
  const downloadChat=async(id:string)=>{
    if(exporting)return;
    setExporting(true);
    try{const result=saveNasJson("mikan-nas-chat-"+id+".json",await chatDebug(id));setNotice(result==="native"?"Choose where to save the private JSON export.":"JSON download requested. Review before sharing.");}
    catch(error){report(error);}
    finally{setExporting(false);}
  };
  const [switching,setSwitching]=useState(false);
  const applyModels=(models:ModelSettings)=>setStatus(old=>old?{...old,...models}:old);
  const switchModel=async(value:string)=>{
    const [provider,model]=JSON.parse(value) as [CloudProvider,string];
    setSwitching(true);try{applyModels(await client.saveModels({provider,model,select:true}));}catch(error){report(error);}finally{setSwitching(false);}
  };
  const switchEffort=async(effort:ReasoningEffort)=>{
    if(!status||busy||switching)return;
    setSwitching(true);try{applyModels(await client.saveModels({provider:status.provider,reasoningEffort:effort}));}catch(error){report(error);}finally{setSwitching(false);}
  };
  const refreshLibrary=async()=>{const [snapshot,list,learn]=await Promise.all([client.library(),client.chats(),client.learning()]);setLibrary(snapshot);setChats(list);setLearning(learn);};
  const setLearningFlags=async(next:LearningSettings)=>{try{await client.saveLearning(next);await refreshLibrary();}catch(error){report(error);}};
  const mutate=async<T,>(action:string,args:object):Promise<T>=>{const result=await client.memoryAction<T>(action,args);await refreshLibrary();return result;};
  const changeMemory=async(action:string,args:object)=>{await mutate(action,args);};
  const openPage=(next:Page)=>{
    if(page==="voice"&&next!=="voice"&&referenceAbort.current)stopSpeech();
    if(saving)return false;
    if(page===next)return true;
    if((page==="personality"||page==="appearance")&&JSON.stringify(draft)!==JSON.stringify(profile)&&!window.confirm("Discard unsaved profile changes?"))return false;
    if(next!=="chat"&&(page==="chat"||page==="control"))setSettingsReturn(page);
    setNotice("");setMenu(null);setDraft(profile);setPage(next);
    if(next==="memory"||next==="history")void refreshLibrary().catch(report);
    return true;
  };
  const openMobileView=(view:MobileView)=>{
    if(openPage("chat")){setMenu(null);setMobileView(view);}
  };
  const settingsBack=mobile&&page!=="control"?settingsReturn:"chat";
  const settingsBackLabel=settingsBack==="control"?"Back to control center":mobile&&mobileView==="character"?"Back to Mikan":mobile&&mobileView==="chats"?"Back to chats":"Back to chat";
  const openChat=async(id:string)=>{
    if(inFlight.current||busy)return;stopSpeech();
    try{const history=await client.messages(id);setActive(id);setMessages(history);setFailedAttempt(null);setPage("chat");setMobileView("chat");setNotice("");localStorage.setItem("mikan-nas-chat",id);}
    catch(error){report(error);}
  };
  const newChat=async()=>{
    if(inFlight.current||busy)return;stopSpeech();
    try{const chat=await client.createChat();setChats(previous=>[chat,...previous]);setMessages([]);setFailedAttempt(null);setActive(chat.id);localStorage.setItem("mikan-nas-chat",chat.id);setPage("chat");setMobileView("chat");setNotice("");}
    catch(error){report(error);}
  };
  const express=(kind:AvatarReactionKind)=>setReaction({kind,serial:++serial.current,source:"test"});
  const save=async(next:CompanionProfile)=>{
    if(saving)return;setSaving(true);setNotice("");
    try{const saved=await client.saveProfile(next);setProfile(saved);setDraft(saved);setNotice("Saved on Beholder.");}
    catch(error){report(error);}
    finally{setSaving(false);}
  };
  const importFile=async(event:ChangeEvent<HTMLInputElement>)=>{
    const selected=event.target.files?.[0];event.target.value="";
    if(!selected)return;
    try{if(selected.size>64000)throw new Error("Profile is too large");const imported=importCompanionProfile(JSON.parse(await selected.text()));setDraft(imported);setNotice("Profile loaded. Review it, then Save settings to apply.");}
    catch(error){report(error);}
  };
  // The transport can disappear while Beholder is still generating. Poll
  // authenticated status + history, never auto-submit another inference.
  const recoveryAttempt=retryChatAttempt(active,busy,failedAttempt,messages.at(-1));
  const recoveryId=recoveryAttempt?.messageId??null;
  const activeOperationId=status?.activeChat?.id??null;
  const recoveryPhase=recoveryId?(recovery?.conversationId===active&&recovery.messageId===recoveryId?recovery.phase:"checking"):null;
  useEffect(()=>{
    if(!authenticated||!active||busy||!recoveryId||!recoveryAttempt)return;
    const attempt=recoveryAttempt;
    let stopped=false,running=false,waiting=true,timer:number|undefined;
    const controller=new AbortController();
    const label=(phase:ChatRecoveryPhase|"checking"|"offline")=>setRecovery({conversationId:active,messageId:recoveryId,phase});
    const cancelTimer=()=>{if(timer!==undefined)window.clearTimeout(timer);timer=undefined;};
    const check=async()=>{
      if(stopped||running||inFlight.current||document.visibilityState!=="visible")return;
      running=true;
      try{
        const ops=await client.operations(controller.signal);
        const history=await client.messages(active,AbortSignal.any([controller.signal,AbortSignal.timeout(8000)]));
        if(stopped||inFlight.current)return;
        setStatus(old=>old?{...old,...ops}:old);
        const phase=chatRecoveryPhase(attempt,ops,history);
        label(phase);waiting=phase==="running"||phase==="blocked";
        if(phase==="complete"){
          setMessages(history);setFailedAttempt(null);setNotice("");stopped=true;
        }else if(phase==="changed"){
          setMessages(history);setFailedAttempt(null);setNotice("Conversation changed. Check the latest messages before sending again.");stopped=true;
          if(!history.some(m=>m.id===attempt.messageId))setInput(previous=>previous||attempt.text);
        }else if(phase==="retry"||history.some(m=>m.id===attempt.messageId))setMessages(history);
      }catch{
        if(!stopped&&!inFlight.current){label("offline");waiting=true;}
      }finally{
        running=false;
        if(!stopped&&waiting&&document.visibilityState==="visible")timer=window.setTimeout(()=>void check(),2500);
      }
    };
    const resume=()=>{if(stopped)return;cancelTimer();label("checking");waiting=true;void check();};
    const visibility=()=>{if(document.visibilityState==="visible")resume();else cancelTimer();};
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("online",resume);
    window.addEventListener("pageshow",resume);
    resume();
    return()=>{stopped=true;controller.abort();cancelTimer();document.removeEventListener("visibilitychange",visibility);window.removeEventListener("online",resume);window.removeEventListener("pageshow",resume);};
  },[authenticated,active,busy,recoveryId,activeOperationId,client]);
  const stopCurrent=async()=>{
    stopSpeech();if(stopping)return;
    setStopping(true);
    try{
      const ops=await client.operations();
      if(ops.activeChat){const next=await client.stopChat(ops.activeChat.id);setStatus(old=>old?{...old,...next}:old);setNotice("Stopping reply…");}
      else {chatAbort.current?.abort();setStatus(old=>old?{...old,...ops}:old);}
    }catch(error){report(error);}
    finally{setStopping(false);}
  };
  const runAttempt=async(attempt:ChatAttempt)=>{
    const {conversationId:id,messageId,text,expectedLastMessageId,privateSearch}=attempt;
    if(id!==active||busy||switching||inFlight.current||status?.busy)return;
    stopSpeech();if(voiceEnabled.current&&status?.voiceAvailable)void audio.unlock().catch(()=>{});
    const voiceAttempt=voiceGeneration.current;
    inFlight.current=true;setBusy(true);setNotice("");setFailedAttempt(null);setPrivateSearchApproval(null);
    const controller=new AbortController();chatAbort.current=controller;
    const stamp=Date.now(),pending="nas-pending-"+messageId;
    setMessages(previous=>{
      const history=previous.filter(m=>m.id!==pending);
      if(!history.some(m=>m.id===messageId))history.push({id:messageId,role:"user",content:text,createdAt:stamp,...(privateSearch===true?{privateSearchOffered:true}:{})});
      return [...history,{id:pending,role:"assistant",content:"",createdAt:stamp+1}];
    });
    let full="",saved:NasMessage|undefined;
    let live:{id:string;feed:NasLiveSpeechFeed;done:Promise<void>;chunks:number;failed:boolean}|undefined;
    let revoked=false;
    const canSpeak=()=>voiceAttempt===voiceGeneration.current&&voiceEnabled.current&&status?.voiceAvailable&&document.visibilityState==="visible";
    const revoke=()=>{
      revoked=true;
      if(live){live.feed.abort();speech.discard();}
    };
    const previewSpeech=(preview:string,speechMessageId?:string)=>{
      if(!canSpeak()||revoked)return;
      if(!preview){if(live)revoke();return;}
      if(!speechMessageId||!liveVoice)return; // untrusted/legacy/final-only preview
      if(live&&live.id!==speechMessageId){revoke();return;}
      if(!live){
        const feed=new NasLiveSpeechFeed(),session={id:speechMessageId,feed,done:Promise.resolve(),chunks:0,failed:false};
        live=session;
        setVoiceNotice("");setSpeaking(true);
        session.done=speech.speakLive(feed,{conversationId:id,messageId:speechMessageId},()=>session.chunks++).catch(error=>{
          session.failed=true;
          if(canSpeak()&&!revoked)setVoiceNotice(error instanceof Error?error.message:"Mikan's local voice is unavailable.");
        }).finally(()=>{if(canSpeak()&&!revoked)setSpeaking(false);});
      }
      if(!live.feed.update(preview))revoke();
    };
    try{
      saved=await client.chat(id,text,delta=>{full+=delta;setMessages(previous=>previous.map(m=>m.id===pending?{...m,content:full}:m));},{messageId,expectedLastMessageId,privateSearch,streamSpeech:!!(canSpeak()&&liveVoice)},(preview,speechMessageId)=>{full=preview;setMessages(previous=>previous.map(m=>m.id===pending?{...m,content:full}:m));previewSpeech(preview,speechMessageId);},controller.signal,setPrivateSearchApproval);
      const reply=saved;
      if(canSpeak()&&reply.inference?.errorCode!=="cancelled"){
        if(live&&!revoked&&!live.failed&&live.id===reply.id&&live.feed.finish(reply.content)){
          // The saved answer agrees with every dispatched phrase. The same
          // live queue reads the remainder; never replay the finished prefix.
        }else if(live){
          if(!live.failed||revoked){
            revoke();const previous=live;
            // Drain the obsolete synthesis without delaying chat completion.
            void previous.done.then(()=>{
              if(canSpeak())void playSpeech(reply.content,{conversationId:id,messageId:reply.id},previous.id===reply.id?previous.chunks:0);
            });
          }
        }else void playSpeech(reply.content,{conversationId:id,messageId:reply.id});
      }else if(live&&voiceAttempt===voiceGeneration.current)stopSpeech();
      setMessages(previous=>previous.map(m=>m.id===pending?reply:m));
      const kind=reply.inference?.errorCode==="cancelled"?null:reactionFromReply(reply.content);if(kind)setReaction({kind,serial:++serial.current,source:"reply"});
    }catch(error){
      if(live&&voiceAttempt===voiceGeneration.current)stopSpeech();
      // Never leave a blank or uncommitted assistant bubble after a failed stream.
      setMessages(previous=>previous.filter(m=>m.id!==pending));
      setRecovery({conversationId:id,messageId,phase:"checking"});
      setFailedAttempt({...attempt,failureNotice:error instanceof Error?error.message:String(error)});setNotice("");
    }finally{
      try{
        const history=await client.messages(id,AbortSignal.timeout(8000));
        if(mounted.current){
          setMessages(history);
          const index=history.findIndex(m=>m.id===messageId);
          if(index>=0&&history[index+1]?.role==="assistant"){setFailedAttempt(null);setNotice("");}
          else if(!saved&&((index>=0&&index!==history.length-1)||(index<0&&expectedLastMessageId!==(history.at(-1)?.id??null)))){
            setFailedAttempt(null);setNotice("Conversation changed. Check the latest messages before sending again.");
            setInput(previous=>previous||text);
          }
        }
      }catch{/* Retain the known reply or retry identity when the network is still unavailable. */}
      try{const list=await client.chats(AbortSignal.timeout(8000));if(mounted.current)setChats(list);}catch{/* Conversation refresh is independent of message recovery. */}
      setPrivateSearchApproval(null);chatAbort.current=null;inFlight.current=false;setBusy(false);
      try{const live=await client.status();if(mounted.current)setStatus(live);}catch{/* Lightweight operation poll will recover. */}
    }
  };
  const send=async(event?:FormEvent)=>{
    event?.preventDefault();
    const text=input.trim(),id=active;
    if(!text||!id||busy||switching||inFlight.current||status?.busy||recoveryPhase&&recoveryPhase!=="retry")return;
    const privateSearch=allowPrivateSearch&&status?.privateSearchAvailable===true;
    setInput("");setAllowPrivateSearch(false);
    await runAttempt({conversationId:id,messageId:newMessageId(),text,expectedLastMessageId:messages.at(-1)?.id??null,privateSearch});
  };
  const decideSearch=async(approve:boolean)=>{
    if(!privateSearchApproval||decidingSearch)return;
    setDecidingSearch(true);
    try{await client.decidePrivateSearch(privateSearchApproval,approve);setPrivateSearchApproval(null);}
    catch(error){report(error);}
    finally{setDecidingSearch(false);}
  };
  const exportFacts=async()=>{
    const snapshot=await client.library();
    const memories=snapshot.facts.map(f=>({...f,pinned:(f.importance??50)>=90}));
    const url=URL.createObjectURL(new Blob([JSON.stringify({schema:"mikan-user-memories",version:1,memories},null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download="mikan-user-memories.json";document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    return {path:"mikan-user-memories.json (browser download)",count:memories.length};
  };
  const deleteChat=async(id:string)=>{
    if(inFlight.current||busy)throw new Error("Wait for the current reply before deleting a chat.");
    inFlight.current=true;setBusy(true);
    try{
      await client.memoryAction("deleteChat",{id});
      setChats(previous=>previous.filter(chat=>chat.id!==id));
      if(active===id){
        setActive(null);setMessages([]);setFailedAttempt(null);setInput("");localStorage.removeItem("mikan-nas-chat");
        // Deletion is already committed; failure to create a replacement must
        // not resurrect the deleted chat or report that deletion failed.
        try{
          const chat=await client.createChat();
          setChats(previous=>[chat,...previous]);setActive(chat.id);localStorage.setItem("mikan-nas-chat",chat.id);
        }catch(error){report(error);}
      }
      try{await refreshLibrary();}catch(error){report(error);}
    }finally{inFlight.current=false;setBusy(false);}
  };
  if(!authenticated)return <main className="nas-gate"><form className="nas-login control-form-section" onSubmit={event=>{event.preventDefault();if(token.trim()===key){setKey("");window.setTimeout(()=>setKey(token.trim()),0);}else setKey(token.trim());}}>
    <img src={portrait} alt="Mikan"/><h1>Welcome home ♡</h1><p>Mikan · Beholder</p>
    <label className="setting-field">NAS access key<input type="password" value={token} autoComplete="off" onChange={event=>setToken(event.target.value)} required/></label>
    <button className="secondary-action" disabled={connecting}>{connecting?<LoaderCircle className="spin" size={16}/>:<Lock size={16}/>} {connecting?"Connecting…":"Unlock Mikan"}</button>
    {notice&&<p role="alert">{notice}</p>}
  </form></main>;
  const outfit=shippedOutfitById(profile.outfitId);
  const avatar=<div className="workspace-avatar-rig" style={{width:"100%",height:"100%"}}>
    {profile.avatarDisplay==="animated"&&!rigError?<IkiAvatar customRig={null} rigUrl={outfit?.bundledUrl||defaultRigUrl}
      rigLabel={outfit?.name||defaultOutfitName} speaking={false} reaction={reaction} debugVisible={false}
      presencePreferences={{followCursor:profile.followCursor,dragSway:false}} dragging={false} verticalOffset={profile.verticalOffset}
      onDebug={()=>{}} onError={setRigError}/>:<img className="character-portrait" src={referencePortrait} alt="Mikan" draggable={false}/>}
  </div>;
  const menuItems:PortraitMenuItem[]=[
    {id:"outfit",label:"Change outfit",children:[{id:"default",label:defaultOutfitName,selected:!profile.outfitId,onSelect:()=>void save({...profile,outfitId:null})},...shippedOutfits.map(item=>({id:item.id,label:item.name,selected:profile.outfitId===item.id,onSelect:()=>void save({...profile,outfitId:item.id})}))]},
    {id:"background",label:"Background",children:AVATAR_BACKGROUNDS.map(item=>({id:item.id,label:item.label,selected:profile.avatarBackground===item.id,onSelect:()=>void save({...profile,avatarBackground:item.id})}))},
    {id:"appearance",label:"Character settings",onSelect:()=>openPage("appearance")}
  ];
  const activityEntries=activity&&activity.conversationId===active?nasActivity(activity.events):[];
  const latest=[...messages].reverse().find(m=>m.role==="assistant")?.id;
  const lastMessage=messages.at(-1);
  const canStop=!!status?.activeChat||!!chatAbort.current;
  const stopButton=<button type="button" className="secondary-action" disabled={stopping||status?.activeChat?.stopping} onClick={()=>void stopCurrent()}><Square size={15}/> {stopping||status?.activeChat?.stopping?"Stopping…":"Stop reply"}</button>;
  const retryAttempt=recoveryPhase==="retry"&&!status?.busy?retryChatAttempt(active,busy,failedAttempt,lastMessage):null;
  const recoveryNotice=recoveryPhase==="running"?"Mikan is still responding on Beholder…":recoveryPhase==="blocked"||recoveryPhase==="retry"&&status?.busy?"Beholder is working. Waiting for it to finish…":recoveryPhase==="offline"?"Connection interrupted. Reconnecting to Beholder…":recoveryPhase==="checking"?"Checking whether Beholder is still responding…":recoveryPhase==="retry"?failedAttempt?.failureNotice||"Mikan hasn't answered this message yet.":"";
  const recoveryWaiting=!!recoveryPhase&&recoveryPhase!=="retry"&&recoveryPhase!=="complete"&&recoveryPhase!=="changed";

  return <main className={"companion nas-app "+(page==="chat"?"default-layout-active":"settings-mode settings-standalone")+(mobile?" nas-mobile":"")}
    style={{"--mikan-font":"Segoe UI, system-ui, sans-serif","--nas-chat-font-size":`${chatFontSize}px`} as CSSProperties}>
    {page==="chat"?<Shell view={mobileView} onViewChange={openMobileView} sidebarVersion={<button type="button" className={"nas-build-label"+(versionMismatch?" mismatch":"")} onClick={()=>void copyVersion()} title="Copy browser and backend build identity" aria-label="Copy NAS version"><span>v{CLIENT_BUILD.version}<small>{CLIENT_BUILD.commit.slice(0,8)}{versionMismatch?" · build mismatch":""}</small></span>{versionCopied?<Check size={14}/>:<Copy size={14}/>}</button>} avatar={avatar} avatarBackground={profile.avatarBackground} onAvatarContextMenu={event=>{event.preventDefault();setMenu({x:event.clientX,y:event.clientY});}}
      chats={chats} activeConversationId={active} transcriptVersion={messages.length+":"+(messages.at(-1)?.content.length||0)+":"+busy}
      busy={busy||recoveryPhase==="running"} muted={!voiceOn} ready memoryIssue={!!(activityError||eventError||learning?.failed)} visionActive={false} visionBusy={false}
      displayName={chats.find(c=>c.id===active)?.title||"Beholder Companion"} lastActivity={busy||recoveryPhase==="running"?"Thinking…":recoveryWaiting?"Reconnecting…":"Ready"} activityEntries={activityEntries} activityError={activityError||eventError}
      webMode unavailable={{voice:!status?.voiceAvailable,vision:true,search:true}} onDrag={()=>{}} onHide={lock}
      onNewChat={()=>void newChat()} onOpenChat={id=>void openChat(id)} onOpenHistory={()=>openPage("history")}
      onCopyChatDebug={async id=>{await navigator.clipboard.writeText(JSON.stringify(await chatDebug(id),null,2));}} onDownloadChatDebug={downloadChat} exporting={exporting}
      onDeleteChat={deleteChat}
      onOpenCurrentLog={()=>openPage("log")} onOpenMemory={()=>openPage("memory")} onOpenSettings={()=>openPage(mobile?"control":"personality")}
      onOpenSearch={()=>openPage("research")} onToggleVision={()=>{}} onVoice={()=>openPage("voice")} onMute={toggleVoice}
      onExpression={express} onOutfit={()=>openPage("appearance")}
      modelPicker={<div className="nas-model-controls">{status?.providers?<NasModelPicker residencyClient={status.localEngine==="radiance"?client:undefined} entries={status.providers.filter(p=>p.configured&&(!status.inferenceProviderLock||p.provider===status.inferenceProviderLock))} current={{provider:status.provider,model:status.model}} disabled={busy||switching||!!status.busy} onSelect={choice=>void switchModel(modelChoiceKey(choice))} onRefresh={async()=>applyModels(await client.refreshArliModels())}/>:<span>Loading cloud models…</span>}{canStop&&stopButton}{status&&<NasTokenUsage client={client} models={status} compact/>}</div>}
      transcript={<>{!messages.length&&<div className="workspace-greeting"><PawPrint size={42}/><strong>Ready for a little conversation?</strong><span>Beholder is awake.</span></div>}
        {messages.map(message=><Bubble key={message.id} message={message} latest={message.id===latest} busy={busy} onCopyError={report}/>)}
        {(notice||recoveryNotice||retryAttempt)&&<div className="workspace-system-feedback nas-reply-feedback" role="status"><Sparkles size={18}/><span>{recoveryNotice||notice||"Mikan hasn't answered this message yet."}</span>{retryAttempt&&<button type="button" className="nas-reply-retry" disabled={busy||switching} onClick={()=>void runAttempt(retryAttempt)}><RefreshCw size={16}/> Retry</button>}</div>}</>}
      composer={<div className="nas-composer-stack">{status?.voiceAvailable&&<div className="nas-thinking-row nas-voice-row"><button type="button" className="secondary-action" aria-pressed={voiceOn} onClick={toggleVoice}>{voiceOn?<Volume2 size={16}/>:<VolumeX size={16}/>} Voice {voiceOn?"on":"off"}</button>{speaking&&<button type="button" className="secondary-action" onClick={stopSpeech}><Square size={14}/> Stop speaking</button>}{voiceNotice&&<small role="status">{voiceNotice}</small>}</div>}{privateSearchApproval&&<div className="workspace-system-feedback nas-private-search-approval" role="group" aria-label="Approve public search" style={{display:"grid",gap:"0.5rem",overflowWrap:"anywhere"}}><strong>Allow this public search?</strong><small>Only the exact query below will be sent to {privateSearchApproval.destination}. Your private context stays out of the search request. Expires after 90 seconds.</small><code style={{whiteSpace:"pre-wrap",unicodeBidi:"plaintext"}}>{privateSearchApproval.query}</code><div style={{display:"flex",gap:"0.5rem",flexWrap:"wrap"}}><button type="button" className="nas-reply-retry" disabled={decidingSearch} onClick={()=>void decideSearch(true)}>Approve exact query</button><button type="button" className="nas-reply-retry" disabled={decidingSearch} onClick={()=>void decideSearch(false)}>Deny</button></div></div>}{status?.privateSearchAvailable&&<label className="nas-thinking-select"><input type="checkbox" checked={allowPrivateSearch} disabled={busy||switching||!!status.busy} onChange={e=>setAllowPrivateSearch(e.target.checked)}/><span>Offer approved public search for next message</span></label>}{!!status?.reasoningOptions?.length&&<div className="nas-thinking-row"><label className="nas-thinking-select"><Brain size={14}/><span>Thinking effort</span><select aria-label="Thinking effort" value={status.reasoningEffort??""} disabled={busy||switching||!!status.busy} onChange={e=>void switchEffort(e.target.value as ReasoningEffort)}>{status.reasoningOptions.map(effort=><option key={effort} value={effort}>{({auto:"Auto",none:"Off",low:"Low",medium:"Medium",high:"High",xhigh:"Extra high"})[effort]}</option>)}</select></label></div>}<form className="input-row" onSubmit={event=>void send(event)}>
        <textarea aria-label="Message Mikan" rows={2} placeholder="Message Mikan…" maxLength={4000} value={input} onChange={event=>setInput(event.target.value)}
          onKeyDown={event=>{if(event.key==="Enter"&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();void send();}}}/>
        {canStop?<button className="send-button chat-paw-send" type="button" aria-label="Stop reply" title="Stop reply" disabled={stopping||status?.activeChat?.stopping} onClick={()=>void stopCurrent()}><Square size={20}/></button>:<button className="send-button chat-paw-send" type="submit" aria-label="Send message" disabled={busy||switching||!!status?.busy||recoveryWaiting||!input.trim()}>{busy?<LoaderCircle className="spin" size={20}/>:<WorkspaceSendPaw/>}</button>}
      </form></div>}/>:<section className="drawer control-center-window" role="dialog" aria-label="Mikan Control Center">
      <header className="drawer-header control-center-header"><button type="button" className="back-button" onClick={()=>openPage(settingsBack)} title={settingsBackLabel} aria-label={settingsBackLabel}><ArrowLeft size={20}/></button>
        <span className="control-header-glyph"><Settings2 size={22}/></span><div className="drawer-title"><strong>{page==="control"?"Control Center":mobile&&page==="appearance"?"Wardrobe & appearance":tabs.find(t=>t.id===page)?.label||"Conversation log"}</strong><span>Mikan's control center · Beholder</span></div>
        <span className="control-local-indicator"><span/> NAS</span></header>
      <div className="settings-layout"><nav className="settings-tabs" aria-label="Settings categories">
        <div className="control-brand"><div className="control-brand-icon"><Cat size={25}/></div><div><strong>Mikan</strong><small>CONTROL CENTER</small></div></div>
        <div className="settings-nav-group"><div className="settings-nav-heading">YOUR COMPANION</div>
          {tabs.map(({id,label,icon:Icon})=><button type="button" key={id} className={"settings-tab"+(page===id?" active":"")} onClick={()=>openPage(id)}><span className="control-nav-icon"><Icon size={19}/></span><span>{label}</span></button>)}
        </div><div className="control-sidebar-decoration"><Sparkles size={13}/><PawPrint size={34}/><Sparkles size={10}/></div>
      </nav><div data-control-page={page} className={(page==="memory"||page==="history")?"settings-body settings-embedded settings-memory-view":"settings-body"}>
        {page==="control"&&<div className="nas-mobile-control-home">
          <div className="nas-mobile-control-hero"><img src={portrait} alt=""/><div><small>YOUR COMPANION</small><h2>Make Mikan yours ♡</h2><p>Everything you need, right at your fingertips.</p></div><Sparkles size={24} aria-hidden="true"/></div>
          <div className="nas-mobile-control-group"><h3>Companion</h3>{tabs.filter(t=>["personality","appearance","voice","memory","history"].includes(t.id)).map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>openPage(id)}><span className="nas-mobile-control-icon"><Icon size={22}/></span><span>{id==="appearance"?"Wardrobe & appearance":label}<small>{controlDescriptions[id]}</small></span><span aria-hidden="true">›</span></button>)}</div>
          <div className="nas-mobile-control-group"><h3>Brain & tools</h3>{tabs.filter(t=>["models","performance","research","knowledge","dungeon-proposals","brain-lab","coding-lab","hindsight"].includes(t.id)).map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>openPage(id)}><span className="nas-mobile-control-icon"><Icon size={22}/></span><span>{label}<small>{controlDescriptions[id]}</small></span><span aria-hidden="true">›</span></button>)}<button type="button" onClick={()=>openPage("log")}><span className="nas-mobile-control-icon"><History size={22}/></span><span>Current conversation log<small>Messages, timing & export</small></span><span aria-hidden="true">›</span></button></div>
          <div className="nas-mobile-control-group"><h3>System</h3>{tabs.filter(t=>["updates","capabilities"].includes(t.id)).map(({id,label,icon:Icon})=><button key={id} type="button" onClick={()=>openPage(id)}><span className="nas-mobile-control-icon"><Icon size={22}/></span><span>{label}<small>{controlDescriptions[id]}</small></span><span aria-hidden="true">›</span></button>)}<button type="button" onClick={()=>void copyVersion()}><span className="nas-mobile-control-icon">{versionCopied?<Check size={22}/>:<Copy size={22}/>}</span><span>Copy build identity<small>v{CLIENT_BUILD.version} · {CLIENT_BUILD.commit.slice(0,8)}</small></span><span aria-hidden="true">›</span></button><button type="button" onClick={lock}><span className="nas-mobile-control-icon"><Lock size={22}/></span><span>Lock Mikan</span><span aria-hidden="true">›</span></button></div>
        </div>}
        {page==="personality"&&<>
          <div className="control-page-note"><WandSparkles size={20}/> Same personality and communication rules as desktop Mikan. Save to apply across browsers.</div>
          <div className="nas-mem-workspace"><MemoryDisclosure title="Profile import & export" description="Transfer your desktop personality settings" icon={<Download size={17}/>}><div className="nas-profile-actions"><button className="secondary-action" onClick={()=>file.current?.click()}><Upload size={15}/> Import desktop profile</button><button className="secondary-action" onClick={()=>downloadProfile(draft)}><Download size={15}/> Export profile</button><input ref={file} type="file" accept=".json,application/json" hidden onChange={event=>void importFile(event)}/></div></MemoryDisclosure></div>
          <div className="settings-section-title">Mikan's personality</div><PersonalityPresets value={draft.personality} onChange={personality=>setDraft(current=>({...current,personality}))}/>
          <div className="settings-section-title">Fine-tune her personality</div><PersonalitySliders value={draft.personality} onChange={personality=>setDraft(current=>({...current,personality}))}/>
          <PersonaCommunicationFields value={draft} onChange={patch=>setDraft(current=>({...current,...patch}))}/>
        </>}
        {page==="voice"&&<section className="control-form-section"><div className="settings-section-title">Mikan’s voice</div><p>Optional local speech using your configured voice reference. No microphone or cloud speech provider.</p><p role="status">{status?.voiceAvailable?"Local voice configured on Beholder.":"Local voice relay is not configured. See the NAS voice setup guide."}</p><button type="button" className="secondary-action" disabled={!status?.voiceAvailable} aria-pressed={voiceOn} onClick={toggleVoice}>{voiceOn?<Volume2 size={16}/>:<VolumeX size={16}/>} Voice {voiceOn?"on":"off"}</button> <button type="button" className="secondary-action" disabled={!status?.voiceAvailable||busy} onClick={()=>void testVoice()}>Test voice</button>{speaking&&<button type="button" className="secondary-action" onClick={stopSpeech}>Stop speaking</button>}{voiceNotice&&<p role="status">{voiceNotice}</p>}<label className="nas-thinking-select"><input type="checkbox" checked={liveVoice} onChange={e=>{setLiveVoice(e.target.checked);try{localStorage.setItem("mikan-nas-live-voice",e.target.checked?"on":"off");}catch{/* session only */}if(!e.target.checked)stopSpeech();}}/><span>Start speaking while writing (Radiance, Thinking Off)</span></label><small>Guarded prose can be spoken before the reply finishes. If a tool call replaces a preview, playback stops; reasoning modes and other providers wait for the saved reply. Restored history stays quiet.</small></section>}
        {page==="voice"&&<NasVoiceReferenceSettings client={client} available={!!status?.voiceAvailable} busy={busy} playing={speaking} onPlay={file=>void playReference(file)} onStop={stopSpeech}/>}
        {page==="appearance"&&<><div className="settings-section-title">Chat appearance</div><section className="control-form-section"><label className="setting-field">Chat font size<select value={chatFontSize} onChange={event=>changeChatFontSize(Number(event.target.value))}>{CHAT_FONT_SIZES.map(size=><option key={size} value={size}>{size} px{size===16?" (default)":""}</option>)}</select></label><p style={{fontSize:chatFontSize,lineHeight:1.5}}>A little more room for our conversations. ♡</p><small>Applies immediately to chat and the message box on this device.</small></section><div className="settings-section-title">Mikan's wardrobe</div>
          <section className="control-form-section"><label className="setting-field">Outfit<select value={draft.outfitId??""} onChange={event=>setDraft(current=>({...current,outfitId:event.target.value||null}))}><option value="">{defaultOutfitName}</option>{shippedOutfits.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="setting-field">Background<select value={draft.avatarBackground} onChange={event=>setDraft(current=>({...current,avatarBackground:event.target.value as CompanionProfile["avatarBackground"]}))}>{AVATAR_BACKGROUNDS.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
          <label className="setting-field">Avatar display<select value={draft.avatarDisplay} onChange={event=>setDraft(current=>({...current,avatarDisplay:event.target.value as CompanionProfile["avatarDisplay"]}))}><option value="animated">Animated Iki</option><option value="portrait">Portrait</option></select></label>
          <label className="setting-field">Vertical position · {draft.verticalOffset}<input type="range" min={-300} max={300} value={draft.verticalOffset} onChange={event=>setDraft(current=>({...current,verticalOffset:Number(event.target.value)}))}/></label>
          <div className="nas-mem-workspace"><MemoryToggle label="Follow cursor" help="Let the animated avatar follow your pointer." checked={draft.followCursor} onChange={followCursor=>setDraft(current=>({...current,followCursor}))}/></div>
          {rigError&&<p role="alert">{rigError}</p>}
          <small>Bundled outfits are shared with desktop. Custom imported rigs are not yet supported in NAS mode.</small></section></>}
        {page==="memory"&&status?.memoryEngine==="hindsight"&&<NasHindsightLibrary key={status.hindsightBackend??"legacy"} client={client} backend={status.hindsightBackend??"legacy"} learning={learning} onChanged={refreshLibrary} onSettings={()=>openPage("hindsight")}/>}
        {page==="memory"&&status?.memoryEngine==="obsidian"&&<MemorySection title="Obsidian only" description="Mikan can read approved Dungeon notes. Saved memory libraries and automatic learning are paused.">
          <div className="nas-mem-actions"><button onClick={()=>openPage("history")}>Chat history</button><button onClick={()=>openPage("hindsight")}>Memory settings</button></div>
        </MemorySection>}
        {(page==="history"||page==="memory"&&status?.memoryEngine==="sqlite")&&<MemoryPanel embedded nasMode historyOnly={status?.memoryEngine!=="sqlite"} key={page+":"+status?.memoryEngine} initialTab={page==="history"?"chats":"facts"}
          conversations={chats} sessionSummaries={status?.memoryEngine!=="sqlite"?[]:library.sessionSummaries} facts={status?.memoryEngine!=="sqlite"?[]:library.facts} characterFacts={status?.memoryEngine!=="sqlite"?[]:library.characterFacts} interests={status?.memoryEngine!=="sqlite"?[]:library.interests}
          onImportInterests={items=>mutate<{inserted:number;duplicates:number}>("importInterests",{items})}
          onEditInterest={(id,item)=>changeMemory("editInterest",{id,item})} onDeleteInterest={id=>changeMemory("deleteInterest",{id})}
          onMoveFactToInterest={(id,item)=>changeMemory("moveFact",{id,item})}
          onMoveInterestToFact={(id,fact,category,tags)=>changeMemory("moveInterest",{id,fact,category,tags})}
          onImportCharacter={items=>mutate<{inserted:number;duplicates:number}>("importCanon",{items})}
          nasLearning={learning?<NasLearningReviews status={learning} client={client} onChanged={refreshLibrary}/>:undefined}
          autoRememberUser={learning?.settings.user??false} autoRememberMikan={learning?.settings.character??false} automaticError={null} onAutoRememberUserChange={user=>{if(learning)void setLearningFlags({...learning.settings,user});}} onAutoRememberMikanChange={character=>{if(learning)void setLearningFlags({...learning.settings,character});}}
          currentId={active} busy={busy} error={notice||null} onClose={()=>openPage("chat")} onNew={()=>void newChat()} onOpen={openChat}
          onDeleteChat={deleteChat} onDeleteSessionSummary={id=>changeMemory("deleteSummary",{id})}
          onAddFact={fact=>changeMemory("addFact",{fact})} onEditFact={(id,fact)=>changeMemory("editFact",{id,fact})} onDeleteFact={id=>changeMemory("deleteFact",{id})}
          onPinFact={(id,pinned)=>changeMemory("pinFact",{id,pinned})} onUpdateFactMetadata={(id,category,tags)=>changeMemory("labelFact",{id,category,tags})}
          onImportFacts={items=>mutate<{inserted:number;duplicates:number}>("importFacts",{items})} onExportFacts={exportFacts}
          onRefresh={refreshLibrary} onAddCharacter={(category,label,value)=>changeMemory("addCanon",{item:{category,label,value}})}
          onEditCharacter={(id,category,label,value)=>changeMemory("editCanon",{id,item:{category,label,value}})} onDeleteCharacter={id=>changeMemory("deleteCanon",{id})}/>}
        {page==="log"&&<div className="nas-mem-workspace nas-control-stack"><MemorySection title="Conversation log" icon={<History size={18}/>} description="Review messages and private diagnostics."><button type="button" className="secondary-action" disabled={!active||exporting} onClick={()=>{if(active)void downloadChat(active);}}>{exporting?<LoaderCircle className="spin" size={16}/>:<Download size={16}/>} Download chat JSON</button><p className="nas-mem-help">Export includes all saved messages and private diagnostics. Review before sharing.</p><small>Selected model: {status?.provider} · {status?.model}</small>{voiceLogError&&<p role="alert">{voiceLogError}</p>}</MemorySection>{messages.map(message=><article key={message.id} className="nas-mem-card nas-control-log"><header className="nas-control-log-author"><span className="nas-mem-icon">{message.role==="assistant"?<Cat size={17}/>:<UserRound size={17}/>}</span><strong>{message.role==="assistant"?"Mikan":"You"}</strong></header><ChatMarkdown text={message.content} onOpenLink={openLink}/>{message.inference&&<MemoryDisclosure title="Inference details" description={message.inference.outcome}><p>{message.inference.provider} · {message.inference.actualModel||message.inference.requestedModel}{!message.inference.actualModel?" (actual model not reported)":""}</p>{message.inference.timing&&<NasTiming timing={message.inference.timing}/>}{message.inference.requestTimeoutMs!=null&&<small>Request timeout: {message.inference.requestTimeoutMs/1000}s</small>}{message.inference.truncated&&<small>Partial answer retained after completion limit.</small>}{message.inference.previousAttempts?.map((attempt,i)=><MemoryDisclosure key={i} title={"Previous failed attempt "+(i+1)} description={attempt.errorCode??"Unknown failure"}><p>{attempt.provider} · {attempt.actualModel??attempt.requestedModel}</p>{attempt.timing&&<NasTiming timing={attempt.timing}/>}</MemoryDisclosure>)}</MemoryDisclosure>}<TtsDetails events={voiceLog?.conversationId===active?voiceLog.events.filter(event=>event.messageId===message.id):[]}/></article>)}</div>}
        {page==="models"&&canStop&&stopButton}
        {page==="models"&&status?.providers&&<NasModels models={status} client={client} onChanged={applyModels} busy={busy||switching||status.busy}/>}
        {page==="performance"&&status?.providers&&<NasPerformance models={status} client={client} onChanged={applyModels} busy={busy||switching||status.busy}/>}
        {page==="brain-lab"&&status?.providers&&<NasBrainLab client={client} models={status} busy={busy||!!status.busy}/>}
        {page==="coding-lab"&&<NasCodingLab client={client} busy={busy||!!status?.busy}/>}
        {page==="hindsight"&&<NasHindsight client={client} onSaved={async()=>{setStatus(await client.status());await refreshLibrary();}}/>}
        {page==="dungeon-proposals"&&<NasDungeonProposals client={client} busy={busy||!!status?.busy||!!status?.memoryBusy}/>}
        {page==="knowledge"&&<NasKnowledge client={client} busy={busy||!!status?.busy||!!status?.memoryBusy}/>}
        {page==="research"&&<NasResearch client={client} busy={busy||!!status?.busy||!!status?.memoryBusy}/>}
        {page==="updates"&&<NasUpdates client={client}/>}
        {page==="capabilities"&&<div className="nas-mem-workspace nas-control-stack"><MemorySection title="Beholder runtime" icon={<Plug2 size={18}/>}><strong>{status?.provider??"Loading provider"} · {status?.model??""}</strong><small>Memory engine: {status?.memoryEngine==="obsidian"?"Obsidian only":status?.memoryEngine==="hindsight"?"Hindsight":"SQLite Legacy"}</small><p className="nas-mem-help">Cloud chat, persistent conversations and persona settings run independently of your PC.</p></MemorySection><MemorySection title="Available here" icon={<Check size={18}/>}><div className="nas-control-feature-list">{["Persistent chat history","Selectable memory engines","Web research & cached knowledge","Read-only Notion integration","Animated Iki, outfits & backgrounds","Brain Lab & inference diagnostics"].map(label=><span key={label}><Check size={16}/>{label}</span>)}</div></MemorySection><MemorySection title="Not connected yet" icon={<Plug2 size={18}/>}><div className="nas-control-feature-list">{["Voice synthesis","Screen capture","Desktop synchronization","Qdrant"].map(label=><span key={label}><span className="nas-control-unavailable-dot"/>{label}</span>)}</div><p className="nas-mem-help">Windows window controls and global hotkeys remain native.</p></MemorySection><MemoryDisclosure title="Legacy prototype"><p>The old prototype remains available at <a href="/legacy">/legacy</a>.</p></MemoryDisclosure></div>}
        {notice&&<p className="settings-note" role="status">{notice}</p>}
        {(page==="personality"||page==="appearance")&&<div className="nas-save-row"><button className="secondary-action" disabled={saving} onClick={()=>void save(draft)}>{saving?"Saving…":"Save settings"}</button></div>}
      </div></div>
      {mobile&&<NasMobileNav active="settings" onNavigate={destination=>destination==="settings"?openPage("control"):openMobileView(destination)}/>}
    </section>}
    {versionMismatch&&<div className="nas-update-notice" role="status"><AlertTriangle size={16}/><span>Browser and server builds differ.</span><button type="button" onClick={()=>{if((input.trim()||busy||saving||((page==="personality"||page==="appearance")&&JSON.stringify(profile)!==JSON.stringify(draft)))&&!window.confirm("Reload Mikan? Unsaved changes or an active reply may be lost."))return;window.location.reload();}}>Reload</button></div>}
    {authenticated&&<NasSentinel client={client} toastBusy={!!memoryToast}/>}
    {memoryToast&&<div className={"workspace-memory-toast detailed nas-memory-toast"+(memoryToast.warning?" warning":"")} key={memoryToast.key} role="status" aria-live="polite">{memoryToast.warning?<AlertTriangle size={17}/>:<Check size={17}/>}<span>{memoryToast.message}</span><button type="button" onClick={()=>{setMemoryToast(null);openPage("memory");}}>Review memories</button><button type="button" aria-label="Dismiss memory notice" onClick={()=>setMemoryToast(null)}><X size={15}/></button></div>}
    {menu&&page==="chat"&&<PortraitContextMenu position={menu} items={menuItems} onClose={()=>setMenu(null)}/>}
  </main>;
}


