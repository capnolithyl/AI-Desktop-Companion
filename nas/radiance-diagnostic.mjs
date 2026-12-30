// Explicit operator-only synthetic probe. No conversation store, private notes,
// model-selected outbound requests, or writes. Run when normal chat is idle.
import {companionTurn} from "./companion-agent.mjs";
import {generateReply} from "./providers.mjs";
import {customBaseUrl} from "./custom-provider.mjs";
import {performance} from "node:perf_hooks";

async function main(){
 const env=process.env;
 if(env.MIKAN_INFERENCE_PROVIDER_LOCK!=="custom"||env.MIKAN_LOCAL_INFERENCE_ENGINE!=="radiance")throw Error("Radiance host lock required");
 const baseUrl=customBaseUrl(env.MIKAN_LOCAL_INFERENCE_BASE_URL);
 if(!new URL(baseUrl).hostname.endsWith(".ts.net")||!env.MIKAN_LOCAL_INFERENCE_API_KEY)throw Error("Authenticated private Tailscale endpoint required");
 const selected={provider:"custom",localInference:true,localEngine:"radiance",baseUrl,key:env.MIKAN_LOCAL_INFERENCE_API_KEY,model:env.MIKAN_LOCAL_INFERENCE_MODEL||"qwen4-35b-a3b-iq4r",reasoningEffort:"none",contextWindow:32768};
 const profile={systemPrompt:"You are Mikan, a playful and intelligent catgirl companion.",personality:{warmth:80,humor:60},communication:{replyLength:"concise"}};
 const foundation={guardian:"Speak as a friendly companion, not as a narrator or as a description of your own personality.",keeper:Array.from({length:90},(_,i)=>"Fictional library shelf "+(i+1)+": the catalogue lists fictional books about astronomy, botany, history and architecture.").join("\n")};
 const prior=[{role:"user",content:"Explain why cats purr in three sentences."}];
 const reply={role:"assistant",content:"Cats purr when relaxed, but also sometimes when stressed or in pain. Purring is a form of communication and may help cats soothe themselves. The sound is produced in the larynx."};
 for(const stream of [false,true]){
  for(const turn of [0,1]){
   const history=turn?[...prior,reply,{role:"user",content:"cool"}]:prior;
   // Identical synthetic message, time and tools for each transport pair.
   // Different times across turns exercise the actual cache-friendly layout.
   const now=new Date(Date.UTC(2026,0,2,12,turn));
   const stats=[],start=performance.now();let firstText=null,calls=0;
   const visible=()=>{if(firstText===null)firstText=Math.round(performance.now()-start);};
   const trace={measure:(_stage,fn)=>fn(),firstText:visible,resetFirstText:()=>{firstText=null;},model:()=>{},usage:(_stage,value)=>stats.push(value)};
   const result=await companionTurn({store:{},conversationId:"synthetic-only",question:history.at(-1).content,history,rawHistory:history,
     memory:{engine:"obsidian",ids:[],auditLines:[],text:""},profile,foundation,selected,mode:"off",now,runtime:{memoryMode:"obsidian"},
     dungeonFiles:async()=>{throw Error("Synthetic diagnostic has no real files");},
     reserve:()=>{calls++;},canRequest:n=>calls+(n??1)<=4,trace,activity:()=>{},
     streamNative:stream,onPreview:visible,onDelta:visible,
     requestModel:params=>generateReply({...params,maxTokens:512})});
   console.log(JSON.stringify({transport:stream?"stream":"buffered",turn:turn+1,answer:result.answer,stats,visibleFirstMs:firstText,totalMs:Math.round(performance.now()-start),calls},null,2));
  }
 }
}
main().catch(()=>{console.error("Radiance synthetic diagnostic failed; check the private service logs.");process.exitCode=1;});
