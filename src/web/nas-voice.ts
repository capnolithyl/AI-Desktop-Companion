import {toSpeechText,splitSpeechText,ProgressiveSpeechFeed,MAX_SPEECH_CHARS} from "../speech.ts";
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
export type VoiceChunkContext=VoiceChatContext&{chunkIndex:number;chunkCount:number|null};
type Synthesize=(text:string,signal:AbortSignal,context?:VoiceChunkContext)=>Promise<ArrayBuffer>;
type Play=(audio:ArrayBuffer,signal:AbortSignal)=>Promise<void>;

/**
 * A guarded, append-only preview feed. The server decides which snapshots may
 * enter this feed. Code/structural markup stays buffered until the saved reply.
 * A changed prefix requires the caller to discard the preview, not append it.
 */
export class NasLiveSpeechFeed extends ProgressiveSpeechFeed {
  private snapshot="";
  constructor(){super("pocket");}
  update(preview:string):boolean{
    const markup=preview.search(/[`<{\[]/);
    const clean=(markup<0?preview:preview.slice(0,markup)).slice(0,MAX_SPEECH_CHARS);
    if(!clean.startsWith(this.snapshot))return false;
    this.append(clean.slice(this.snapshot.length));
    this.snapshot=clean;
    return true;
  }
  override finish(markdown:string){return super.finish(markdown.slice(0,MAX_SPEECH_CHARS));}
}

type SpeechRun={playback:AbortController;synthesis:AbortController;feed?:NasLiveSpeechFeed};
/** Synthesize one phrase ahead of playback, including guarded live text.
 * A retracted preview stops playback immediately but drains its one in-flight
 * synthesis before a replacement starts (the PC relay is single-flight).
 * User cancellation still aborts both requests immediately.
 */
export class NasSpeechQueue{
  private current:SpeechRun|null=null;
  private readonly synthesize:Synthesize;
  private readonly play:Play;
  constructor(synthesize:Synthesize,play:Play){this.synthesize=synthesize;this.play=play;}
  stop(){this.current?.feed?.abort();this.current?.playback.abort();this.current?.synthesis.abort();this.current=null;}
  discard(){this.current?.feed?.abort();this.current?.playback.abort();}
  async speak(markdown:string,context?:VoiceChatContext,offset=0){
    const phrases=voicePhrases(markdown);
    if(!phrases.length){this.stop();return;}
    await this.run((async function*(){yield* phrases;})(),context,phrases.length+offset,offset);
  }
  async speakLive(feed:NasLiveSpeechFeed,context:VoiceChatContext,onChunk:()=>void){
    await this.run(feed[Symbol.asyncIterator](),context,null,0,feed,onChunk);
  }
  private async run(iterator:AsyncIterator<string>,context:VoiceChatContext|undefined,count:number|null,offset:number,feed?:NasLiveSpeechFeed,onChunk?:()=>void){
    this.stop();
    const run:SpeechRun={playback:new AbortController(),synthesis:new AbortController(),feed};
    this.current=run;
    const signal=run.playback.signal;
    let pending:Promise<{done:true}|{audio:ArrayBuffer}|{error:unknown}>|undefined;
    let i=offset;
    const next=()=> (async():Promise<{done:true}|{audio:ArrayBuffer}>=>{
      const item=await iterator.next();
      if(item.done||signal.aborted)return {done:true};
      const index=i++;onChunk?.();
      const audio=await this.synthesize(item.value,run.synthesis.signal,context?{...context,chunkIndex:index,chunkCount:count}:undefined);
      return {audio};
    })().catch(error=>({error}));
    try{
      pending=next();
      while(true){
        const result=await pending;
        signal.throwIfAborted();
        if("error" in result)throw result.error;
        if("done" in result)break;
        pending=next();
        await this.play(result.audio,signal);
      }
    }catch(error){if(!signal.aborted){run.synthesis.abort();throw error;}}
    finally{
      // A discarded preview may still be rendering on the relay. Wait for it
      // before the caller starts final speech. No stale audio can play.
      feed?.abort();
      await pending;
      if(this.current===run)this.current=null;
    }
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
