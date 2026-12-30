// Cloud-only provider adapter. Credentials remain on the NAS, never in browser responses.
import {customBaseUrl} from "./custom-provider.mjs";
export function providerConfig(env = process.env) {
  const provider = (env.MIKAN_PROVIDER || "nvidia").toLowerCase();
  if (!["nvidia","openrouter","gemini","groq","cerebras","arli"].includes(provider)) throw new Error("Unsupported MIKAN_PROVIDER");
  const defaults = {
    nvidia:"nvidia/nemotron-3-ultra-550b-a55b",
    openrouter:"openrouter/free",
    gemini:"gemini-2.5-flash",groq:"openai/gpt-oss-120b",cerebras:"gpt-oss-120b",arli:"Qwen3.8-27B"
  };
  const model = (env.MIKAN_MODEL || defaults[provider]).trim();
  if (!/^[\w./:-]{2,120}$/.test(model)) throw new Error("Invalid MIKAN_MODEL");
  const key = env[{nvidia:"NVIDIA_API_KEY",openrouter:"OPENROUTER_API_KEY",gemini:"GEMINI_API_KEY",groq:"GROQ_API_KEY",cerebras:"CEREBRAS_API_KEY",arli:"ARLIAI_API_KEY"}[provider]];
  if (!key || key.length < 12) throw new Error("Configure the selected provider API key in nas/.env");
  return { provider, model, key };
}
// Only allowlisted numeric quota metadata; never retain raw provider bodies or arbitrary headers.
export function quotaHeaders(headers){
  const result={};
  for(const name of ["retry-after","x-ratelimit-limit","x-ratelimit-remaining","x-ratelimit-reset","x-ratelimit-limit-requests","x-ratelimit-remaining-requests","x-ratelimit-reset-requests","x-ratelimit-limit-tokens","x-ratelimit-remaining-tokens","x-ratelimit-reset-tokens","ratelimit-limit","ratelimit-remaining","ratelimit-reset"]){
    const value=headers?.get(name);
    if(value&&value.length<=80&&(/^(?:[0-9]+(?:\.[0-9]+)?(?:ms|s|m|h|d)?)+$/.test(value)||(name==="retry-after"&&/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(value))))result[name]=value;
  }
  return result;
}
function remoteError(status) {
  return Object.assign(new Error("Model request failed ("+status+")"),{upstreamStatus:status});
}
// Export only bounded, allowlisted diagnostic metadata. Never persist raw error text,
// response bodies, query content, credentials, or arbitrary network headers.
const failureCodes=new Set(["request-timeout","unsupported-reasoning-effort","first-output-timeout","stream-idle-timeout","output-limit","empty-output","incomplete-stream","invalid-agent-stream","invalid-agent-tool-call","incomplete-tool-stream","missing-stream","missing-structured-output","arli-request-in-flight","local-quota","local-minute","local-daily","cooldown","ECONNRESET","ECONNREFUSED","ETIMEDOUT","ENOTFOUND","EAI_AGAIN","UND_ERR_CONNECT_TIMEOUT","UND_ERR_HEADERS_TIMEOUT","UND_ERR_BODY_TIMEOUT","UND_ERR_SOCKET","UND_ERR_ABORTED","ERR_TLS_CERT_ALTNAME_INVALID","CERT_HAS_EXPIRED","invalid_request_error","rate_limit_exceeded","invalid_api_key","model_not_found","context_length_exceeded","insufficient_quota","tool_use_failed","authentication_error","permission_denied","server_error"]);
const safeFailureCode=value=>failureCodes.has(value)?value:null;
const httpStatus=value=>Number.isInteger(value)&&value>=100&&value<=599?value:null;
export function failureDiagnostic(error,{elapsedMs,timeoutMs,headersMs,firstOutputMs,signal}={}){
  const status=httpStatus(error?.upstreamStatus??error?.status);
  const code=safeFailureCode(error?.providerCode)??safeFailureCode(error?.code)??safeFailureCode(error?.cause?.code);
  const timeout=["request-timeout","first-output-timeout","stream-idle-timeout"].includes(code)||error?.name==="TimeoutError"||["ETIMEDOUT","UND_ERR_CONNECT_TIMEOUT","UND_ERR_HEADERS_TIMEOUT","UND_ERR_BODY_TIMEOUT"].includes(code);
  const kind=signal?.aborted?"cancelled":timeout?"timeout":status===429?"rate-limit":status===401||status===403?"authentication-or-permission":status===400||status===422?"invalid-request":status===404?"not-found":status>=500?"upstream-error":status?"http-error":code?"inference-or-network":error?.name==="SyntaxError"?"invalid-json":error?.name==="TypeError"?"network-or-response":"unknown";
  const d={kind,httpStatus:status,code};
  for(const [k,v] of Object.entries({elapsedMs,timeoutMs,headersMs,firstOutputMs}))if(Number.isFinite(v)&&v>=0)d[k]=Math.round(v);
  return d;
}
async function providerHttpError(response){
  const error=remoteError(response.status);
  // The body is untrusted. Keep only recognized enum codes, never its message.
  try{const body=await response.json();const code=safeFailureCode(body?.error?.code)??safeFailureCode(body?.error?.type);if(code)error.providerCode=code;}catch{/* Status still provides useful evidence. */}
  return error;
}

// Do not retain reasoning prose, raw upstream errors, tool arguments or keys.
const safeReason=value=>typeof value==="string"&&/^[a-zA-Z0-9_-]{1,40}$/.test(value)?value:null;
// Radiance reports engine-side durations/rates separately from client wall time.
const radianceTimings=value=>{
  const result={};
  for(const [key,field] of Object.entries({ttft_ms:"ttftMs",prompt_ms:"prefillMs",predicted_ms:"generationMs",total_ms:"totalMs",prompt_per_second:"prefillTokensPerSecond",predicted_per_second:"generationTokensPerSecond"})){
    const n=value?.[key];if(typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1e9)result[field]=n;
  }
  return Object.keys(result).length?result:null;
};
const tokenCount=value=>Number.isSafeInteger(value)&&value>=0&&value<=10000000?value:null;
export function inferenceError(code){return Object.assign(Error(code),{code});}
// Use the selected endpoint's explicit locality, not the provider name.
export function replyFailureMessage(selected,errorCode,upstreamStatus,status,timeoutMetadata={}){
  const local=selected.localInference===true;
  if(errorCode==="cancelled")return "Reply stopped.";
  if(upstreamStatus===429||status===429)return local?"Local inference server is rate limited (HTTP 429). Retry later.":"Provider quota reached (HTTP 429). No automatic retry.";
  if(errorCode==="invalid-agent-answer")return (local?"Local model":"Model")+" returned invalid tool syntax or no usable prose. Retry the message.";
  if(errorCode==="output-limit")return "Model exhausted its completion budget (including hidden reasoning) before returning usable prose. "+(selected.provider==="arli"?"Try a higher Arli completion budget in Models & providers → Budgets, or a different model.":"Try a shorter request or a different model.");
  if(errorCode==="first-output-timeout")return "No model output arrived within "+timeoutMetadata.firstOutputTimeoutMs/1000+" seconds. Retry or adjust Arli first-output timeout in Models & providers → Budgets.";
  if(errorCode==="stream-idle-timeout")return "Model output stalled for "+timeoutMetadata.streamIdleTimeoutMs/1000+" seconds. Retry or adjust Arli streaming idle timeout in Models & providers → Budgets.";
  if(errorCode==="request-timeout")return (local?"The local inference request":"The provider request")+" timed out. Retry or select a different model.";
  return (local?"Local inference failed (":"Provider reply failed (")+selected.provider+(upstreamStatus?" HTTP "+upstreamStatus:"")+"). "+(errorCode?"Reason: "+errorCode+". ":"")+(local?"Check the local inference server and model.":"Check the selected model and provider quota.");
}
// Guard the entire HTTP response (including streaming), not just dispatch.
let arliInFlight=false;
export async function generateReply(args){
  if(args.config.provider!=="arli")return generateCloudReply(args);
  args.signal?.throwIfAborted();
  if(arliInFlight)throw Object.assign(inferenceError("arli-request-in-flight"),{status:409});
  arliInFlight=true;
  try{return await (args.progressTimeouts?generateWithProgressDeadline(args):generateCloudReply(args));}
  finally{arliInFlight=false;}
}
async function generateWithProgressDeadline(args){
  const {firstOutputMs,idleMs}=args.progressTimeouts;
  const deadline=new AbortController();
  const signal=args.signal?AbortSignal.any([args.signal,deadline.signal]):deadline.signal;
  let timer;
  const arm=(ms,code)=>{clearTimeout(timer);if(!signal.aborted)timer=setTimeout(()=>deadline.abort(inferenceError(code)),ms);};
  const progress=()=>arm(idleMs,"stream-idle-timeout");
  arm(firstOutputMs,"first-output-timeout");
  try{
    const result=await generateCloudReply({...args,signal,progressDeadline:true,onProgress:progress,onFirstOutput:()=>{progress();args.onFirstOutput?.();}});
    signal.throwIfAborted();
    return result;
  }catch(error){if(!args.signal?.aborted&&deadline.signal.aborted)throw deadline.signal.reason;throw error;}
  finally{clearTimeout(timer);}
}
async function generateCloudReply({config, system, history, onDelta=()=>{}, onModel=()=>{}, onUsage=()=>{}, onResponse=()=>{}, fetchImpl=fetch, temperature=0.7, maxTokens=4096,timeoutMs=120000,allowPartialAgent=false,signal,structuredTool,agentTools,agentToolChoice="auto",agentThinking=false,agentEffort,rejectTruncated=false,agentStream=false,onAgentText=()=>{},onAgentTools=()=>{},onFirstOutput=()=>{},onTransport=()=>{},progressDeadline=false,onProgress=()=>{}}) {
  const {provider,model,key} = config;
  const radiance=provider==="custom"&&config.localInference===true&&config.localEngine==="radiance";
  const radianceEffort=radiance?(structuredTool?"none":agentEffort??config.reasoningEffort??"none"):null;
  if(radiance&&!["none","low","high","xhigh"].includes(radianceEffort))throw inferenceError("unsupported-reasoning-effort");
  const requestTimeout=radiance?300000:provider==="arli"&&[120000,180000,300000,600000].includes(timeoutMs)?timeoutMs:120000;
  const deadline=progressDeadline?null:AbortSignal.timeout(requestTimeout);
  const requestSignal=deadline?(signal?AbortSignal.any([signal,deadline]):deadline):signal;
  const ultra=provider==="nvidia"&&model==="nvidia/nemotron-3-ultra-550b-a55b";
  // Ultra documents enable_thinking and medium_effort in chat_template_kwargs.
  // Only the experimental engine opts into this; legacy callers stay unchanged.
  const effort=ultra&&["none","medium","high"].includes(agentEffort)?agentEffort:null;
  const effortTemplate=effort?{enable_thinking:effort!=="none",...(effort==="medium"?{medium_effort:true}:{}),...(effort==="none"?{force_nonempty_content:true}:{})}:null;
  const groq=provider==="groq",cerebras=provider==="cerebras";
  if(cerebras){
    if(model!=="gpt-oss-120b")throw inferenceError("unsupported-cerebras-model");
    // Bound the requested output reservation, since Cerebras precharges an estimate.
    maxTokens=Math.min(maxTokens,agentEffort==="high"?6144:agentTools||structuredTool?2048:4096);
  }
  if(groq){
    if(!["openai/gpt-oss-120b","openai/gpt-oss-20b"].includes(model))throw inferenceError("unsupported-groq-model");
    maxTokens=Math.min(maxTokens,agentEffort==="high"?3072:2048);
  }
  const groqEffort=agentEffort==="high"?"high":agentEffort==="medium"?"medium":"low";
  if(agentTools&&(!["nvidia","groq","cerebras","arli","custom"].includes(provider)||provider==="custom"&&config.customNativeTools===false))throw inferenceError("agent-provider-not-supported");
  if (provider === "gemini") {
    onTransport(false);
    const contents = history.map(m=>({
      role:m.role==="assistant"?"model":"user", parts:[{text:m.content}]
    }));
    const response = await fetchImpl(
      "https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent",
      {method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},
        body:JSON.stringify({systemInstruction:{parts:[{text:system}]},contents,
          generationConfig:{maxOutputTokens:maxTokens,temperature,...(structuredTool?{responseMimeType:"application/json"}:{})}}),
        signal:requestSignal}
    );
    onResponse({status:response.status,headers:quotaHeaders(response.headers)});
    const raw = await response.text();
    if (!response.ok) throw remoteError(response.status);
    const json = JSON.parse(raw);
    if(typeof json.modelVersion==="string"&&json.modelVersion.length<=160&&/^[\w./:-]+$/.test(json.modelVersion)&&!json.modelVersion.includes(key))onModel(json.modelVersion);
    const candidate=json.candidates?.[0];
    const finish=safeReason(candidate?.finishReason);
    const candidateTokens=tokenCount(json.usageMetadata?.candidatesTokenCount),thoughtTokens=tokenCount(json.usageMetadata?.thoughtsTokenCount);
    onUsage({finishReason:finish,inputTokens:tokenCount(json.usageMetadata?.promptTokenCount),outputTokens:candidateTokens===null?null:candidateTokens+(thoughtTokens??0),reasoningTokens:thoughtTokens,maxTokens});
    const result = (candidate?.content?.parts||[]).filter(part=>!part.thought)
      .map(part=>part.text||"").join("").trim();
    if (!result) throw inferenceError(finish==="MAX_TOKENS"?"output-limit":"empty-output");
    onFirstOutput();
    if(structuredTool&&finish==="MAX_TOKENS")throw inferenceError("output-limit");
    onDelta(result);
    return result;
  }

  const url = provider==="custom"?customBaseUrl(config.baseUrl)+"/chat/completions":provider==="nvidia"
    ? "https://integrate.api.nvidia.com/v1/chat/completions"
    : groq?"https://api.groq.com/openai/v1/chat/completions":cerebras?"https://api.cerebras.ai/v1/chat/completions":provider==="arli"?"https://api.arliai.com/v1/chat/completions":"https://openrouter.ai/api/v1/chat/completions";
  const response = await fetchImpl(url,{
    method:"POST",...(provider==="custom"?{redirect:"error"}:{}),
    headers:{...(config.localInference&&!key?{}:{"Authorization":"Bearer "+key}),"Content-Type":"application/json",
      ...(provider==="openrouter"?{"HTTP-Referer":"https://github.com/capnolithyl/AI-Desktop-Companion","X-Title":"Mikan NAS"}:{})},
    body:JSON.stringify({model,stream:!structuredTool&&(!agentTools||agentStream),...(provider==="arli"?{n:1,parallel_tool_calls:false,hide_thinking:true,include_reasoning:false}:{}),...(groq?{max_completion_tokens:maxTokens,reasoning_effort:groqEffort,include_reasoning:false,parallel_tool_calls:false}:cerebras?{max_completion_tokens:maxTokens,reasoning_effort:groqEffort,reasoning_format:"hidden",parallel_tool_calls:false}:provider==="arli"?{max_completion_tokens:maxTokens}:{max_tokens:maxTokens}),temperature,...(radiance?{reasoning_effort:radianceEffort}:{}),
      ...(agentTools?{tools:agentTools,tool_choice:agentToolChoice,...(agentStream&&!groq&&!cerebras?{stream_options:{include_usage:true}}:{})}:structuredTool?{tools:[structuredTool],tool_choice:"required"}:groq||cerebras?{}:{stream_options:{include_usage:true}}),
      // Same model-specific evidence setting used by the desktop NVIDIA adapter.
      ...(effortTemplate&&!structuredTool?{chat_template_kwargs:effortTemplate}:(structuredTool||agentTools)&&ultra?{chat_template_kwargs:agentTools&&agentThinking?{enable_thinking:true}:{enable_thinking:false,force_nonempty_content:true}}:{}),
      messages:[{role:"system",content:system},...history.map(m=>agentTools&&m.role==="tool"?{role:"tool",tool_call_id:m.tool_call_id,content:m.content}:agentTools&&m.role==="assistant"&&m.tool_calls?{role:"assistant",content:m.content??null,tool_calls:m.tool_calls}:{role:m.role,content:m.content})]}),
    signal:requestSignal
  });
  onResponse({status:response.status,headers:quotaHeaders(response.headers)});
  if (!response.ok) throw await providerHttpError(response);
  if(structuredTool||agentTools&&(!agentStream||response.headers?.get("content-type")?.includes("application/json"))||provider==="custom"&&response.headers?.get("content-type")?.includes("application/json")){
    onTransport(false);
    const data=await response.json(),choice=data.choices?.[0],message=choice?.message;
    const finish=safeReason(choice?.finish_reason);
    const engineTiming=radiance?radianceTimings(data.timings):null;
    if(message?.content||message?.tool_calls?.length)onFirstOutput();
    onUsage({finishReason:finish,...(engineTiming?{engineTiming}:{}),outputTokens:tokenCount(data.usage?.completion_tokens),reasoningTokens:tokenCount(data.usage?.completion_tokens_details?.reasoning_tokens),maxTokens,...(radiance||effort||groq||cerebras?{reasoningEffort:radianceEffort??effort??groqEffort}:{}),inputTokens:tokenCount(data.usage?.prompt_tokens),...(tokenCount(data.usage?.prompt_tokens_details?.cached_tokens)!==null?{cachedInputTokens:tokenCount(data.usage?.prompt_tokens_details?.cached_tokens)}:{})});
    if(typeof data.model==="string"&&data.model.length<=160&&/^[\w./:-]+$/.test(data.model)&&(!key||!data.model.includes(key)))onModel(data.model);
    if(finish==="length"){
      const partial=agentTools&&typeof message?.content==="string"&&!message?.tool_calls?.length?message.content.trim().slice(0,60000):"";
      if(allowPartialAgent&&provider==="arli"&&partial&&!message?.tool_calls)return {content:partial,toolCalls:[],truncated:true};
      if(allowPartialAgent&&provider==="arli"&&partial&&Array.isArray(message?.tool_calls)&&message.tool_calls.length===0)return {content:partial,toolCalls:[],truncated:true};
      throw Object.assign(inferenceError("output-limit"),partial?{partial}:{});
    }
    if(agentTools){
      const calls=Array.isArray(message?.tool_calls)?message.tool_calls:[];
      if(calls.length>6||calls.some(c=>typeof c.id!=="string"||c.id.length>200||c.type!=="function"||typeof c.function?.name!=="string"||typeof c.function?.arguments!=="string"||c.function.arguments.length>32000)||new Set(calls.map(c=>c.id)).size!==calls.length)throw inferenceError("invalid-agent-tool-call");
      const content=typeof message?.content==="string"?message.content.trim():"";
      if(!calls.length&&!content)throw inferenceError("empty-output");
      return {content,toolCalls:calls.map(c=>({id:c.id,type:"function",function:{name:c.function.name,arguments:c.function.arguments}}))};
    }
    if(!structuredTool){const content=typeof message?.content==="string"?message.content.trim():"";if(!content)throw inferenceError("empty-output");onDelta(content);return content;}
    const matching=message?.tool_calls?.filter(c=>c.function?.name===structuredTool.function.name)??[];
    if(matching.length===1&&typeof matching[0].function.arguments==="string")return matching[0].function.arguments;
    // Some OpenAI-compatible models provide JSON content instead of a tool call.
    if(!matching.length&&typeof message?.content==="string"&&message.content.trim())return message.content.trim();
    throw inferenceError("missing-structured-output");
  }
  if (!response.body) throw inferenceError("missing-stream");
  onTransport(true);

  const decoder = new TextDecoder();
  let buffer = "", result = "",finishReason=null,outputTokens=null,reasoningTokens=null,inputTokens=null,cachedInputTokens=null,sawDone=false,firstOutput=false;
  let engineTiming=null;
  const assembled=new Map();
  const markOutput=()=>{onProgress();if(!firstOutput){firstOutput=true;onFirstOutput();}};
  const readLine = line => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if(data==="[DONE]"){sawDone=true;return;}
    if(!data)return;
    let event;
    try {event=JSON.parse(data);}catch{if(agentTools)throw inferenceError("invalid-agent-stream");return;}
    if (event.error){const status=Number(event.error.code)===429?429:undefined;if(status)onResponse({status,headers:quotaHeaders(response.headers),stream:true});throw Object.assign(new Error("Provider rejected the stream"),{upstreamStatus:status});}
    if(typeof event.model==="string"&&event.model.length<=160&&/^[\w./:-]+$/.test(event.model)&&(!key||!event.model.includes(key)))onModel(event.model);
    finishReason=safeReason(event.choices?.[0]?.finish_reason)??finishReason;
    const usage=event.usage??event.x_groq?.usage;
    if(radiance)engineTiming=radianceTimings(event.timings)??engineTiming;
    inputTokens=tokenCount(usage?.prompt_tokens)??inputTokens;
    cachedInputTokens=tokenCount(usage?.prompt_tokens_details?.cached_tokens)??cachedInputTokens;
    outputTokens=tokenCount(usage?.completion_tokens)??outputTokens;
    reasoningTokens=tokenCount(usage?.completion_tokens_details?.reasoning_tokens)??reasoningTokens;
    const choice=event.choices?.[0],piece=choice?.delta;
    // Reasoning tokens can indicate real progress without being displayed or retained.
    if([piece?.reasoning_content,piece?.reasoning].some(v=>typeof v==="string"&&v.length>0))onProgress();
    if(agentTools&&Array.isArray(piece?.tool_calls)&&piece.tool_calls.length){
      if(piece.tool_calls.some(c=>[c?.id,c?.function?.name,c?.function?.arguments].some(v=>typeof v==="string"&&v.length>0)))markOutput();if(!assembled.size)onAgentTools();
      for(const c of piece.tool_calls){
        if(!Number.isInteger(c.index)||c.index<0||c.index>=6)throw inferenceError("invalid-agent-tool-call");
        const row=assembled.get(c.index)??{id:"",type:"function",function:{name:"",arguments:""}};
        if(c.type!==undefined&&c.type!=="function")throw inferenceError("invalid-agent-tool-call");
        for(const field of ["id","name","arguments"]){const v=field==="id"?c.id:c.function?.[field];if(v===undefined||v===null)continue;if(typeof v!=="string")throw inferenceError("invalid-agent-tool-call");if(field==="id")row.id+=v;else row.function[field]+=v;}
        if(row.id.length>200||row.function.name.length>200||row.function.arguments.length>32000)throw inferenceError("invalid-agent-tool-call");
        assembled.set(c.index,row);
      }
    }
    const delta=piece?.content;
    const text = typeof delta==="string" ? delta :
      Array.isArray(delta) ? delta.filter(x=>x.type==="text").map(x=>x.text||"").join("") : "";
    if (text) {
      result += text;
      if (result.length > 60000) throw new Error("Reply exceeded length limit");
      markOutput();
      if(agentTools){if(!assembled.size)onAgentText(result);}else onDelta(text);
    }
  };
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk,{stream:true});
    if (buffer.length > 2_000_000) throw new Error("Provider stream too large");
    let cut;
    while ((cut=buffer.indexOf("\n"))!==-1) {
      const line=buffer.slice(0,cut).trimEnd();
      buffer=buffer.slice(cut+1);
      readLine(line);
    }
  }
  buffer+=decoder.decode();
  if (buffer.trim()) readLine(buffer.trim());
  onUsage({finishReason,...(engineTiming?{engineTiming}:{}),outputTokens,reasoningTokens,maxTokens,sawDone,...(radiance||effort||groq||cerebras?{reasoningEffort:radianceEffort??effort??groqEffort}:{}),inputTokens,...(cachedInputTokens!==null?{cachedInputTokens}:{})});
  if(agentTools){
    if(!sawDone&&!finishReason)throw inferenceError("incomplete-stream");
    if(finishReason==="length"){
      if(allowPartialAgent&&provider==="arli"&&!assembled.size&&result.trim())return {content:result.trim(),toolCalls:[],truncated:true};
      throw inferenceError("output-limit");
    }
    const calls=[...assembled.entries()].sort((a,b)=>a[0]-b[0]).map(([,c])=>c);
    if(calls.some(c=>!c.id||!c.function.name)||new Set(calls.map(c=>c.id)).size!==calls.length||finishReason==="tool_calls"&&!calls.length)throw inferenceError("invalid-agent-tool-call");
    if(calls.length&&!["tool_calls","stop","function_call"].includes(finishReason))throw inferenceError("incomplete-tool-stream");
    if(!calls.length&&!result.trim())throw inferenceError("empty-output");
    return {content:result.trim(),toolCalls:calls};
  }
  if(rejectTruncated&&finishReason==="length")throw Object.assign(inferenceError("output-limit"),{partial:result.trim()});
  if (!result.trim()) throw inferenceError(finishReason==="length"?"output-limit":"empty-output");
  if(!sawDone&&!finishReason)throw inferenceError("incomplete-stream");
  return result.trim();
}

