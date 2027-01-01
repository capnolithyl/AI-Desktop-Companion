import test from "node:test";
import assert from "node:assert/strict";
import {createVoiceProxy,normalizePocketWav,voiceOptions,validateReferenceUpdate,voiceMetricsFromHeader} from "../voice.mjs";
import {NasSpeechQueue,NasLiveSpeechFeed,voicePhrases} from "../../src/web/nas-voice.ts";
import {openStore} from "../storage.mjs";
import {makeServer} from "../server.mjs";

function wav(){
 const b=Buffer.alloc(48);b.write("RIFF",0);b.writeUInt32LE(1000000000,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(1000000000,40);return b;
}
const secret="a".repeat(48),url="http://100.64.1.2:8767";
test("private operator URL and token required; invalid config never enables voice",()=>{
 assert.deepEqual(voiceOptions({}),{});
 assert.deepEqual(voiceOptions({MIKAN_TTS_RELAY_URL:url,MIKAN_TTS_RELAY_TOKEN:secret}),{url,token:secret});
 assert.deepEqual(voiceOptions({MIKAN_TTS_RELAY_URL:"https://example.tailnet.ts.net:8443",MIKAN_TTS_RELAY_TOKEN:secret}),{url:"https://example.tailnet.ts.net:8443",token:secret});
 for(const bad of ["https://example.org","http://8.8.8.8","http://100.64.1.2/other","http://user@100.64.1.2","http://100.64.1.2/?x=y"])assert.deepEqual(voiceOptions({MIKAN_TTS_RELAY_URL:bad,MIKAN_TTS_RELAY_TOKEN:secret}),{});
 assert.deepEqual(voiceOptions({MIKAN_TTS_RELAY_URL:url,MIKAN_TTS_RELAY_TOKEN:"short"}),{});
});
test("Pocket placeholder WAV sizes are repaired, malformed audio is refused",()=>{
 const out=normalizePocketWav(wav());assert.equal(out.readUInt32LE(4),40);assert.equal(out.readUInt32LE(40),4);
 assert.throws(()=>normalizePocketWav(Buffer.alloc(100)),/invalid PCM/);
});
test("proxy sends bounded text only to fixed private relay without redirects",async()=>{
 let seen;const proxy=createVoiceProxy({url,token:secret,fetcher:async(u,o)=>{seen={u,o};return new Response(wav(),{headers:{"Content-Type":"audio/wav"}});}});
 const out=await proxy.speak("Hi");
 assert.equal(seen.u,url+"/speak");assert.equal(seen.o.headers.Authorization,"Bearer "+secret);assert.deepEqual(JSON.parse(seen.o.body),{text:"Hi"});assert.equal(seen.o.redirect,"error");assert.equal(out.length,48);
 await assert.rejects(proxy.speak("a".repeat(421)),/1–420/);
});
test("voice proxy failure and concurrent request do not affect chat",async()=>{
 let release;const proxy=createVoiceProxy({url,token:secret,fetcher:()=>new Promise(r=>{release=r;})});
 const pending=proxy.speak("First");await assert.rejects(proxy.speak("Second"),/busy/);
 release(new Response("private upstream details",{status:500}));await assert.rejects(pending,/unavailable/);
});
test("phrases preserve readable text, omit code, and respect transport cap",()=>{
 const chunks=voicePhrases("Hello, sweetie. **How are you?**\n\n\`\`\`js\nsecretCode()\n\`\`\`\n"+("A long sentence ".repeat(120))+".");
 assert.match(chunks.join(" "),/Hello, sweetie/);assert.doesNotMatch(chunks.join(" "),/secretCode/);assert.ok(chunks.every(c=>c.length<=420));
});
test("speech queue plays in order and cancels stale audio",async()=>{
 const spoken=[],texts=[];
 const queue=new NasSpeechQueue(async(text)=>{texts.push(text);return new TextEncoder().encode(text).buffer;},async(data)=>{spoken.push(new TextDecoder().decode(data));});
 await queue.speak("Hello there, sweetie. This is a second sentence.");
 assert.deepEqual(spoken,texts);assert.ok(spoken.length>=2);
 let release,started;const stopped=[],entered=new Promise(r=>started=r);
 const q=new NasSpeechQueue(()=>new Promise(r=>{release=r;started();}),async()=>{stopped.push("audio");});
 const wait=q.speak("This is no longer wanted.");await entered;q.stop();release(new ArrayBuffer(2));await wait;
 assert.deepEqual(stopped,[]);
});
test("authenticated NAS voice endpoint returns WAV, never private relay credentials",async()=>{
 const store=openStore(":memory:");const key="b".repeat(48);
 const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"fake"},voiceConfig:{url,token:secret,fetcher:async()=>new Response(wav(),{headers:{"Content-Type":"audio/wav"}})}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+server.address().port;
 try{
  assert.equal((await fetch(base+"/api/voice/speak",{method:"POST",body:"{}"})).status,401);
  const status=await (await fetch(base+"/api/status",{headers:{Authorization:"Bearer "+key}})).json();assert.equal(status.voiceAvailable,true);assert.doesNotMatch(JSON.stringify(status),new RegExp(secret));
  const headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
  assert.equal((await fetch(base+"/api/voice/speak",{method:"POST",headers,body:JSON.stringify({text:"hello",voice:"bad"})})).status,400);
  const res=await fetch(base+"/api/voice/speak",{method:"POST",headers,body:JSON.stringify({text:"hello"})});assert.equal(res.status,200);assert.equal(res.headers.get("content-type"),"audio/wav");assert.equal(Buffer.from(await res.arrayBuffer()).readUInt32LE(40),4);
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});
test("reference proxy sends only scoped authenticated requests, rejects arbitrary paths and old relays",async()=>{
 const data={revision:"original",filename:"mikan.wav",transcript:"Hello",sizeBytes:48,original:true,privatePath:"never expose"};
 const calls=[];
 const proxy=createVoiceProxy({url,token:secret,fetcher:async(u,o)=>{
  calls.push({u,o});
  if(u.endsWith("/audio"))return new Response(wav(),{headers:{"Content-Type":"audio/wav"}});
  return new Response(JSON.stringify(data),{headers:{"Content-Type":"application/json"}});
 }});
 assert.deepEqual(await proxy.reference(),{revision:"original",filename:"mikan.wav",transcript:"Hello",sizeBytes:48,original:true});
 assert.equal((await proxy.referenceAudio()).length,48);
 await proxy.saveReference({action:"save",expectedRevision:"original",confirm:true,transcript:"hello"});
 assert.equal(calls[2].u,url+"/reference");
 assert.equal(calls[2].o.headers.Authorization,"Bearer "+secret);
 await assert.rejects(proxy.saveReference({action:"save",expectedRevision:"original",confirm:true,transcript:"hello",path:"/etc/passwd"}),/Invalid reference/);
 await assert.rejects(proxy.saveReference({action:"save",expectedRevision:"original",confirm:true,transcript:"hello",filename:"../secret.wav",audioBase64:"AAAA"}),/Select a WAV/);
 const old=createVoiceProxy({url,token:secret,fetcher:async()=>new Response("",{status:404})});
 await assert.rejects(old.reference(),/Update the Mikan OS voice relay/);
});
test("NAS reference routes require owner auth; bounded metadata, audio and explicit edit",async()=>{
 const store=openStore(":memory:"),key="b".repeat(48);
 const data={revision:"original",filename:"mikan.wav",transcript:"Original",sizeBytes:48,original:true};
 let changed=null;
 const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"fake"},voiceConfig:{url,token:secret,fetcher:async(u,o)=>{
  if(u.endsWith("/audio"))return new Response(wav(),{headers:{"Content-Type":"audio/wav"}});
  if(o.method==="POST")changed=JSON.parse(o.body);
  return new Response(JSON.stringify(data),{headers:{"Content-Type":"application/json"}});
 }}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+server.address().port+"/api/voice/reference";
 const headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 try{
  assert.equal((await fetch(base)).status,401);
  assert.equal((await fetch(base+"/audio")).status,401);
  assert.equal((await fetch(base,{method:"POST",body:"{}"})).status,401);
  assert.deepEqual(await (await fetch(base,{headers})).json(),data);
  assert.equal((await fetch(base+"/audio",{headers})).headers.get("content-type"),"audio/wav");
  assert.equal((await fetch(base,{method:"POST",headers,body:JSON.stringify({action:"save",expectedRevision:"original",transcript:"No confirm"})})).status,400);
  assert.equal(changed,null);
  const body={action:"save",expectedRevision:"original",confirm:true,transcript:"New"};
  assert.equal((await fetch(base,{method:"POST",headers,body:JSON.stringify(body)})).status,200);
  assert.deepEqual(changed,body);
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});

test("voice engine setting is bounded, sanitized and backwards compatible",async()=>{
 const metadata={revision:"original",filename:"mikan.wav",transcript:"Hello",sizeBytes:48,original:true,engine:"omnivoice",steps:16,omniAvailable:true,lastEngine:"pocket-fallback",privatePath:"do not expose"};
 const input={action:"engine",expectedRevision:"original",confirm:true,engine:"omnivoice",steps:16};
 assert.deepEqual(validateReferenceUpdate(input),input);
 for(const steps of [7,33,16.5,true,"16"])assert.throws(()=>validateReferenceUpdate({...input,steps}),/Invalid voice engine/);
 assert.throws(()=>validateReferenceUpdate({...input,engine:"other"}),/Invalid voice engine/);
 assert.throws(()=>validateReferenceUpdate({...input,path:"/tmp/bad"}),/Invalid reference/);
 const proxy=createVoiceProxy({url,token:secret,fetcher:async()=>new Response(JSON.stringify(metadata),{headers:{"Content-Type":"application/json"}})});
 const result=await proxy.saveReference(input);
 assert.equal(result.steps,16);assert.equal(result.engine,"omnivoice");assert.equal(result.lastEngine,"pocket-fallback");assert.equal(result.privatePath,undefined);
});
test("actual engine receipt survives NAS relay; unknown engine is never forwarded",async()=>{
 const store=openStore(":memory:"),key="b".repeat(48);
 let engine="pocket-fallback";
 const server=makeServer({store,key,config:{provider:"nvidia",model:"fixture",key:"fake"},voiceConfig:{url,token:secret,fetcher:async()=>new Response(wav(),{headers:{"Content-Type":"audio/wav","x-mikan-voice-engine":engine}})}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 try{
  const request=()=>fetch("http://127.0.0.1:"+server.address().port+"/api/voice/speak",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({text:"test"})});
  let response=await request();assert.equal(response.headers.get("x-mikan-voice-engine"),"pocket-fallback");await response.arrayBuffer();
  engine="private/unexpected";response=await request();assert.equal(response.headers.get("x-mikan-voice-engine"),null);await response.arrayBuffer();
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});

test("relay metrics accept explicit bounded data, never arbitrary paths or private text",()=>{
 const m={actualEngine:"omnivoice",requestedEngine:"omnivoice",selectedSteps:24,actualSteps:24,backend:"Vulkan1",synthesisMs:900,relayElapsedMs:1000,privatePath:"secret",text:"private"};
 const valid=voiceMetricsFromHeader(JSON.stringify(m),"omnivoice");
 assert.equal(valid.actualSteps,24);assert.equal(valid.backend,"Vulkan1");assert.equal(valid.privatePath,undefined);assert.equal(valid.text,undefined);
 for(const bad of [{...m,actualSteps:8},{...m,synthesisMs:-1},{...m,backend:"/etc/private"},{...m,relayElapsedMs:1}]){
  assert.equal(voiceMetricsFromHeader(JSON.stringify(bad),"omnivoice"),null);
 }
 assert.equal(voiceMetricsFromHeader(JSON.stringify(m),"pocket"),null);
});
test("speech queue links ordered chunks to saved assistant message; test speech stays unlinked",async()=>{
 const received=[];
 const queue=new NasSpeechQueue(async(text,signal,context)=>{received.push(context);return new ArrayBuffer(2);},async()=>{});
 await queue.speak("Hello, sunshine. This is another sentence.",{conversationId:"conversation",messageId:"assistant"});
 assert.ok(received.length>=2);assert.ok(received.every((c,i)=>c.conversationId==="conversation"&&c.messageId==="assistant"&&c.chunkIndex===i&&c.chunkCount===received.length));
 await queue.speak("Test voice.");
 assert.equal(received.at(-1),undefined);
});
test("authenticated chat export records scoped actual TTS timings, fallback and errors, not voice text",async()=>{
 const store=openStore(":memory:"),key="b".repeat(48),chat=store.newConversation(),other=store.newConversation();
 const user=store.append(chat.id,"user","User question"),reply=store.append(chat.id,"assistant","Assistant reply");
 const pcm=Buffer.alloc(48044);wav().copy(pcm);pcm.writeUInt32LE(48000,40);
 let result="omnivoice";
 let metrics={actualEngine:"omnivoice",requestedEngine:"omnivoice",selectedSteps:24,actualSteps:24,backend:"Vulkan0",synthesisMs:500,relayElapsedMs:550,privatePath:"never log"};
 const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"fake"},voiceConfig:{url,token:secret,fetcher:async(u,o)=>{
  assert.deepEqual(Object.keys(JSON.parse(o.body)),["text"]);
  if(result==="failed")return new Response("ULTRA PRIVATE ERROR",{status:502});
  return new Response(pcm,{headers:{"Content-Type":"audio/wav","x-mikan-voice-engine":result,"x-mikan-voice-metrics":JSON.stringify(metrics)}});
 }}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+server.address().port;
 const headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
 const speak=(body,h=headers)=>fetch(base+"/api/voice/speak",{method:"POST",headers:h,body:JSON.stringify(body)});
 const context={text:"TTS text not separately stored",conversationId:chat.id,messageId:reply.id,chunkIndex:0,chunkCount:3};
 try{
  assert.equal((await speak(context,{})).status,401);
  assert.equal((await speak({...context,conversationId:other.id})).status,404);
  assert.equal((await speak({...context,messageId:user.id})).status,404);
  assert.equal((await speak({...context,chunkIndex:3})).status,400);
  const response=await speak(context);assert.equal(response.status,200);await response.arrayBuffer();
  result="pocket-fallback";metrics={...metrics,actualEngine:result,actualSteps:null,fallbackReason:"timeout",failedAttemptMs:800,synthesisMs:400,relayElapsedMs:1200};
  await (await speak({...context,chunkIndex:1})).arrayBuffer();
  result="failed";assert.equal((await speak({...context,chunkIndex:2})).status,502);
  result="pocket-fallback";await (await speak({text:"Unlinked test"})).arrayBuffer();
  const exp=await (await fetch(base+"/api/conversations/"+chat.id+"/export",{headers})).json();
  assert.equal(exp.ttsEvents.length,3);
  const logPath=base+"/api/conversations/"+chat.id+"/voice-diagnostics";
  assert.equal((await fetch(logPath)).status,401);
  assert.deepEqual((await (await fetch(logPath,{headers})).json()).ttsEvents,exp.ttsEvents);
  assert.deepEqual((await (await fetch(base+"/api/conversations/"+other.id+"/voice-diagnostics",{headers})).json()).ttsEvents,[]);
  const [a,b,c]=exp.ttsEvents;
  assert.equal(a.messageId,reply.id);assert.equal(a.chunkIndex,0);assert.equal(a.actualSteps,24);
  assert.equal(a.audioDurationMs,1000);assert.equal(a.realTimeFactor,0.5);assert.ok(a.nasElapsedMs>=0);
  assert.equal(b.fallbackReason,"timeout");assert.equal(b.failedAttemptMs,800);assert.equal(b.actualSteps,null);
  assert.equal(c.status,"failed");assert.equal(c.errorCode,"relay-unavailable");
  assert.doesNotMatch(JSON.stringify(exp.ttsEvents),/TTS text not separately stored|never log|ULTRA PRIVATE ERROR|Unlinked test/);
  assert.deepEqual((await (await fetch(base+"/api/conversations/"+other.id+"/export",{headers})).json()).ttsEvents,[]);
  assert.ok(!("ttsEvents" in (await (await fetch(base+"/api/conversations/"+chat.id+"/messages",{headers})).json())));
  store.db.prepare("DELETE FROM conversations WHERE id=?").run(chat.id);
  assert.equal(store.db.prepare("SELECT count(*) AS n FROM nas_voice_events").get().n,0);
 }finally{await new Promise(r=>server.close(r));store.db.close();}
});


test("guarded live speech plays before final answer and continues without replaying the prefix",{timeout:3000},async()=>{
 const feed=new NasLiveSpeechFeed(),sent=[],played=[];
 let enter;const firstPlayed=new Promise(r=>enter=r);
 const q=new NasSpeechQueue(async(text,signal,context)=>{
  sent.push({text,context});return new TextEncoder().encode(text).buffer;
 },async audio=>{played.push(new TextDecoder().decode(audio));enter();});
 const prefix="Hello there, my little sunshine! ";
 const final=prefix+"This is another sentence. And here is the ending.";
 const done=q.speakLive(feed,{conversationId:"c",messageId:"a"},()=>{});
 assert.ok(feed.update(prefix));
 await firstPlayed; // model deliberately has not finished yet
 assert.deepEqual(played,["Hello there, my little sunshine!"]);
 assert.ok(feed.update(prefix+"This is another sentence. "));
 assert.ok(feed.finish(final));
 await done;
 assert.equal(played.join(" "),final);
 assert.deepEqual(played,sent.map(x=>x.text));
 assert.ok(sent.every((x,i)=>x.context.chunkCount===null&&x.context.chunkIndex===i));
});

test("a retracted live preview drains in-flight synthesis, drops queued audio, then reads the replacement once",{timeout:3000},async()=>{
 const feed=new NasLiveSpeechFeed(),played=[],sent=[];
 let release,enter;const entered=new Promise(r=>enter=r);
 const q=new NasSpeechQueue(async(text,signal,context)=>{
  sent.push({text,context});
  if(sent.length===1)await new Promise(r=>{release=r;enter();});
  return new TextEncoder().encode(text).buffer;
 },async audio=>played.push(new TextDecoder().decode(audio)));
 const done=q.speakLive(feed,{conversationId:"c",messageId:"a"},()=>{});
 assert.ok(feed.update("Let me tell you something provisional. "));
 await entered;
 assert.equal(feed.update("A different answer. "),false);
 q.discard();release();await done;
 assert.deepEqual(played,[]);
 await q.speak("The actual final answer.",{conversationId:"c",messageId:"a"},1);
 assert.deepEqual(played,["The actual final answer."]);
 assert.equal(sent[1].context.chunkIndex,1);
});

test("live speech never sends incomplete structural markup and stops on mute",{timeout:3000},async()=>{
 const feed=new NasLiveSpeechFeed(),sent=[];
 const q=new NasSpeechQueue(async text=>{sent.push(text);return new ArrayBuffer(4);},async()=>{});
 const done=q.speakLive(feed,{conversationId:"c",messageId:"a"},()=>{});
 assert.ok(feed.update("Hello there, my little sunshine! \`unfinished code."));
 await new Promise(r=>setTimeout(r,20));
 q.stop();await done;
 assert.deepEqual(sent,["Hello there, my little sunshine!"]);
 assert.equal(feed.finish("Hello there, my little sunshine! Another line."),false);
});


test("voice preset requests use bounded labels and opaque IDs, and relay metadata exposes no local files", async()=>{
 const id="a".repeat(32),base={expectedRevision:"original",confirm:true};
 const save={...base,action:"save",transcript:"Hello",presetName:"Soft voice"};
 assert.deepEqual(validateReferenceUpdate(save),save);
 for(const presetName of [""," ","a".repeat(65),"bad\nname",null])assert.throws(()=>validateReferenceUpdate({...save,presetName}),/preset name/);
 for(const action of ["preset-activate","preset-delete"]){
  const request={...base,action,presetId:id};assert.deepEqual(validateReferenceUpdate(request),request);
  assert.throws(()=>validateReferenceUpdate({...request,presetId:"../secret"}),/Invalid voice preset/);
  assert.throws(()=>validateReferenceUpdate({...request,path:"/etc/passwd"}),/Invalid reference/);
 }
 const metadata={revision:"original",filename:"voice.wav",transcript:"Hello",sizeBytes:48000,original:true,presets:[{id,name:"Mikan",filename:"voice.wav",file:"private-path",transcript:"private"}],activePresetId:id};
 const proxy=createVoiceProxy({url:"http://127.0.0.1:8767",token:"x".repeat(48),fetcher:async()=>new Response(JSON.stringify(metadata),{headers:{"Content-Type":"application/json"}})});
 const result=await proxy.reference();
 assert.deepEqual(result.presets,[{id,name:"Mikan",filename:"voice.wav"}]);assert.equal(result.activePresetId,id);
 metadata.activePresetId="wrong";await assert.rejects(proxy.reference(),/Invalid voice preset metadata/);
});
