import {toSpeechText,splitSpeechText} from "../speech.ts";
import {TextChunker} from "./uvi-text-chunker.ts";

export const VOICE_ENABLED_KEY="mikan-nas-voice-enabled";
export function voicePhrases(markdown:string):string[]{
  const text=toSpeechText(markdown);
  if(!text)return [];
  const segmenter=new TextChunker({firstChunkMinChars:12,minChars:24,maxChars:180,firstChunkAtClause:false});
  // Bound on-screen spoken output; transcript remains unmodified.
  return [...segmenter.push(text.slice(0,8000)),...segmenter.flush()].filter(Boolean).flatMap(p=>splitSpeechText(p,400,400));
}
export type VoiceChatContext={conversationId:string;messageId:string};
export type VoiceChunkContext=VoiceChatContext&{chunkIndex:number;chunkCount:number};
type Synthesize=(text:string,signal:AbortSignal,context?:VoiceChunkContext)=>Promise<ArrayBuffer>;
type Play=(audio:ArrayBuffer,signal:AbortSignal)=>Promise<void>;

/** Uvi-inspired phrase queue. Synthesize one phrase ahead of playback, cancel
 * on a new turn/mute/lock. Only accepted final assistant prose enters here. */
export class NasSpeechQueue{
  private current:AbortController|null=null;
  private readonly synthesize:Synthesize;
  private readonly play:Play;
  constructor(synthesize:Synthesize,play:Play){this.synthesize=synthesize;this.play=play;}
  stop(){this.current?.abort();this.current=null;}
  async speak(markdown:string,context?:VoiceChatContext){
    this.stop();
    const phrases=voicePhrases(markdown);
    if(!phrases.length)return;
    const controller=new AbortController();this.current=controller;
    const signal=controller.signal;
    const next=(p:string,i:number)=>this.synthesize(p,signal,context?{...context,chunkIndex:i,chunkCount:phrases.length}:undefined).then(audio=>({audio}),error=>({error}));
    try{
      let pending=next(phrases[0],0);
      for(let i=0;i<phrases.length;i++){
        const result=await pending;
        signal.throwIfAborted();
        if("error" in result)throw result.error;
        // Attach a rejection handler immediately, including cancellation.
        if(i+1<phrases.length)pending=next(phrases[i+1],i+1);
        await this.play(result.audio,signal);
      }
    }catch(error){if(!signal.aborted){controller.abort();throw error;}}
    finally{if(this.current===controller)this.current=null;}
  }
}
/** Unlock WebAudio from the owner's explicit toggle/send gesture on mobile.
 * Decode each bounded WAV buffer, not a public URL or browser system voice. */
export class NasAudioOutput{
  private context:AudioContext|null=null;
  unlock(){
    if(!this.context||this.context.state==="closed")this.context=new AudioContext();
    return this.context.resume();
  }
  async play(audio:ArrayBuffer,signal:AbortSignal){
    const context=this.context;
    if(!context||context.state!=="running")throw Error("Tap Voice output to enable playback.");
    const buffer=await context.decodeAudioData(audio);
    signal.throwIfAborted();
    const source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);
    await new Promise<void>((resolve,reject)=>{
      const cleanup=()=>{signal.removeEventListener("abort",stop);source.disconnect();};
      const stop=()=>{try{source.stop();}catch{/* not started */}cleanup();reject(signal.reason);};
      source.onended=()=>{cleanup();resolve();};
      signal.addEventListener("abort",stop,{once:true});
      if(signal.aborted){stop();return;}
      source.start();
    });
  }
}
