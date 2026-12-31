import {EVAL_FACTS} from "../src/brain-eval-fixtures.ts";
import {openStore} from "./storage.mjs";
export function seedEvalStore(){
  const store=openStore(":memory:");
  try{
    const fact=store.db.prepare("INSERT INTO user_memories(id,fact,category,tags_json,created_at,updated_at) VALUES(?,?,?,?,?,?)");
    const usage=store.db.prepare("INSERT INTO user_memory_usage(memory_id,importance) VALUES(?,?)");
    for(const f of EVAL_FACTS){fact.run(f.id,f.fact,f.category,JSON.stringify(f.tags??[]),f.updatedAt,f.updatedAt);usage.run(f.id,f.importance??50);}
    return store;
  }catch(e){store.db.close();throw e;}
}

// seedEvalStore above is only used by the packaged embedding smoke test.
// A lab chat has the normal transcript schema, but its messages never enter
// the owner's searchable dialogue, summaries, imports or background workers.
export function labSession(owner){
  let session,timer;
  function close(){
    clearTimeout(timer);
    session?.db.close();
    session=undefined;
  }
  function idle(){
    clearTimeout(timer);
    timer=setTimeout(close,30*60*1000);
    timer.unref();
  }
  function create(){
    close();
    const transcript=openStore(":memory:");
    const chat=transcript.newConversation();
    session={...transcript,getProfile:owner.getProfile,listMemories:owner.listMemories,
      library:owner.library,learning:owner.learning};
    idle();
    return chat;
  }
  return {create,close,idle,hold:()=>clearTimeout(timer),find:id=>session?.exists(id)?session:null};
}

export function observeTurn({build,selected,mode,requestModel,scrub}){
  const report={build,provider:selected.provider,model:selected.model,mode,
    requests:[],activity:[],memoryAttempts:[],memoryCommitted:false};
  async function observe(args){
    const {system,history,agentTools,agentToolChoice,metricStage,maxTokens}=args;
    const call={stage:metricStage,system,history:structuredClone(history),tools:agentTools,
      toolChoice:agentToolChoice,maxTokens};
    report.requests.push(call);
    // Summarize the evidence actually handed to the model, without another file read.
    if(!report.dungeon)for(const entry of history??[]){
      if(entry.role!=="tool")continue;
      let data;
      try{data=JSON.parse(entry.content);}catch{continue;}
      if(data?.coverage!=="whole-files"||!Array.isArray(data.notes))continue;
      const {notes,...coverage}=data;
      report.dungeon={...coverage,files:notes.map(({path,modifiedAt,content})=>({
        path,modifiedAt,bytes:Buffer.byteLength(content??"")
      }))};
      break;
    }
    const start=Date.now();
    try{
      const result=await requestModel(args);
      if(result?.toolCalls){call.toolCalls=structuredClone(result.toolCalls);if(typeof result.content==="string")call.responseContent=result.content.slice(0,60000);}
      else if(typeof result==="string"&&(metricStage==="agent-answer"||metricStage==="context-compaction"))call.responseContent=result.slice(0,60000);
      return result;
    }catch(error){call.failed=true;throw error;}
    finally{call.elapsedMs=Date.now()-start;}
  }
  function capture(engine,role,eligible){
    report.memoryAttempts.push({source:"automatic",engine,role,eligible,blocked:eligible});
    return eligible;
  }
  function draft(drafts,stage){
    const item={source:"model",tool:"propose_dungeon_notes",drafts,blocked:true};
    report.memoryAttempts.push(item);
    try{return stage();}catch(error){item.validationFailed=true;throw error;}
  }
  return {report,observe,capture,draft,export:()=>JSON.parse(JSON.stringify(report,
    (_,value)=>typeof value==="string"?scrub(value):value))};
}
