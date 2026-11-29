import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createHindsightClient,createHindsight,createHindsightRouter,formatHindsight,recallContext,ownerRetainItem} from "../hindsight.mjs";
test("bounded metadata preserves event and mention dates",()=>{
  const lines=formatHindsight({results:[{id:"a",type:"observation",text:"Moved to Hamburg",occurred_start:"2026-11-27",mentioned_at:"2026-11-28"}]});
  assert.equal(JSON.parse(lines[0]).occurred_start,"2026-11-27");
  assert.equal(JSON.parse(lines[0]).mentioned_at,"2026-11-28");
});
test("recall prefers observations, no reflect or redirect",async()=>{
  let call;const client=createHindsightClient({fetcher:async(url,opts)=>{call={url:String(url),opts};return {ok:true,json:async()=>({results:[]})};}});
  await client.recall("sandbox","music");
  assert.match(call.url,/sandbox\/memories\/recall$/);
  assert.equal(JSON.parse(call.opts.body).prefer_observations,true);
  assert.equal(JSON.parse(call.opts.body).max_tokens,500);
  assert.equal(call.opts.redirect,"error");
});
test("unavailable recall can fall back, strict benchmark cannot",async()=>{
  const client={recall:async()=>{throw Error("offline");}};
  assert.equal(await recallContext(client,"test","q",{text:""}),null);
  await assert.rejects(recallContext(client,"test","q",{text:""},{strict:true}));
});
test("default off, explicit consent, idle queue and daily dream caps",async()=>{
  const db=new DatabaseSync(":memory:");db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'); INSERT INTO messages VALUES('u','I love metal');");
  let retained=0,dreamed=0,clock=Date.parse("2026-11-27T12:00:00Z");const client={health:async()=>({status:"healthy",database:"connected"}),retain:async()=>{retained++;return {success:true};},models:async()=>({items:[]}),create:async()=>{dreamed++;return {operation_id:"op"};},operation:async()=>({status:"completed"})};
  const h=createHindsight({db,client,now:()=>clock});const u={id:"u",content:"I love metal"};
  assert.equal(h.enqueue(u,"c",true),false);
  await h.save({mode:"hindsight",capture:true,dreams:true,dailyBatches:1,dailyDreams:1});
  assert.equal(h.enqueue(u,"c",false),false);
  assert.equal(h.enqueue(u,"c",true),true);
  await h.tick({idleMs:1000,consent:true});assert.equal(retained,0);
  await h.tick({idleMs:61000,consent:true});assert.equal(retained,1);
  await h.tick({idleMs:31*60000,consent:true});assert.equal(dreamed,1);
  await h.tick({idleMs:31*60000,consent:true});await h.tick({idleMs:31*60000,consent:true});assert.equal(dreamed,1);
  db.close();
});

test("empty benchmark recall is valid, not a transport failure",async()=>{const r=await recallContext({recall:async()=>({results:[]})},"test","q",{text:"",ids:[],auditLines:[]},{strict:true});assert.equal(r.engine,"hindsight");assert.deepEqual(r.auditLines,[]);});

test("local backend keeps queues, configuration and dream state isolated; selected client follows switch",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'); INSERT INTO messages VALUES('u','I love metal');");
  const calls=[];
  const make=label=>({health:async()=>({status:"healthy",database:"connected"}),recall:async()=>{calls.push(label);return {results:[]};}});
  const router=createHindsightRouter({db,legacyClient:make("legacy"),localClient:make("local")});
  const prefs={mode:"hindsight",capture:true,dreams:false,dailyBatches:1,dailyDreams:0};
  await router.save(prefs);
  router.enqueue({id:"u",content:"I love metal"},"c",true);
  assert.equal(router.status().queued,1);
  assert.equal((await router.probe("local")).selectedBackend,"legacy");
  await router.save({...prefs,backend:"local"});
  assert.equal(router.status().backend,"local");
  assert.equal(router.status().queued,0);
  await router.client.recall("test","query");
  await router.save({...prefs,backend:"legacy"});
  assert.equal(router.status().queued,1);
  await router.client.recall("test","query");
  assert.deepEqual(calls,["local","legacy"]);
  db.close();
});

test("automatic recall evidence has a compact fact cap",()=>{const rows=Array.from({length:30},(_,i)=>({id:String(i),type:"world",text:"Fact "+i}));assert.equal(formatHindsight({results:rows}).length,8);});

test("retain anchors original local date rather than ingestion or UTC midnight",()=>{
 const item=ownerRetainItem({id:"source",content:"Tomorrow Rowan covers my shift.",createdAt:Date.parse("2026-11-28T00:03:31Z")});
 assert.equal(item.timestamp,"2026-11-28T00:03:31.000Z");
 assert.equal(item.metadata.local_date,"2026-11-27");
 assert.match(item.context,/Friday, November 27, 2026/);
 assert.match(item.context,/actor, recipient/);
 assert.equal(item.content,"Tomorrow Rowan covers my shift.");
 assert.equal(item.metadata.source_message_id,"source");
});
test("compact model evidence retains full bounded audit record",async()=>{
 const fact={id:"source-id",document_id:"doc-id",type:"world",text:"Rowan covers both children. "+"A".repeat(600),mentioned_at:"2026-11-28T00:03:31Z"};
 const r=await recallContext({recall:async()=>({results:[fact]})},"bank","q",{text:"",ids:[],auditLines:[]});
 assert.match(r.text,/Rowan covers both children/);assert.doesNotMatch(r.text,/"occurred_start"|source-id|doc-id/);
 assert.equal(JSON.parse(r.auditLines[0]).document_id,"doc-id");assert.equal(JSON.parse(r.auditLines[0]).text,fact.text);
});

test("Hindsight recall errors report safe HTTP and timeout metadata, not raw response content",async()=>{
  const base={text:"",ids:[],auditLines:[]};let observed;
  const client=createHindsightClient({fetcher:async()=>new Response("private upstream message",{status:429,headers:{"retry-after":"20","x-secret":"private"}})});
  assert.equal(await recallContext(client,"test","private query",base,{onOutcome:v=>{observed=v;}}),null);
  assert.equal(observed.status,"http-429");assert.equal(observed.diagnostic.kind,"rate-limit");assert.equal(observed.diagnostic.httpStatus,429);assert.equal(observed.diagnostic.timeoutMs,10000);
  assert.deepEqual(observed.diagnostic.quotaHeaders,{"retry-after":"20"});
  assert.ok(!JSON.stringify(observed).includes("private"));
  const timed=createHindsightClient({fetcher:async()=>{throw new DOMException("private","TimeoutError");}});
  await recallContext(timed,"test","private query",base,{onOutcome:v=>{observed=v;}});
  assert.equal(observed.status,"timeout");assert.equal(observed.diagnostic.timeoutMs,10000);assert.equal(observed.diagnostic.httpStatus,null);
});

test("diagnostic bank inspection paginates and explicitly reports limits or unavailable banks",async()=>{
  const {inspectHindsightBank}=await import("../hindsight.mjs");
  const rows=Array.from({length:101},(_,i)=>({id:"fact-"+i,text:"Memory "+i,fact_type:"world",document_id:"doc-"+i,metadata:{source_message_id:"message-"+i,api_key:"not-exported"},embedding:[0.1,0.2]}));
  const calls=[];
  const client={listMemories:async(bank,{offset,limit})=>{calls.push({bank,offset,limit});return {items:rows.slice(offset,offset+limit),total:rows.length};}};
  const result=await inspectHindsightBank(client,"test");
  assert.equal(result.status,"complete");assert.equal(result.exported,101);assert.equal(result.total,101);
  assert.deepEqual(calls.map(x=>x.offset),[0,100]);assert.equal(result.items[100].document_id,"doc-100");
  assert.equal(result.items[0].metadata.source_message_id,"message-0");assert.ok(!JSON.stringify(result).includes("not-exported"));assert.equal(result.items[0].embedding,undefined);
  const capped=await inspectHindsightBank(client,"test",{maxRows:5});assert.equal(capped.status,"size-limit");assert.equal(capped.exported,5);
  const failed=await inspectHindsightBank({listMemories:async()=>{throw Object.assign(Error("private error"),{status:404});}},"missing");
  assert.equal(failed.status,"not-found");assert.equal(failed.exported,0);assert.ok(!JSON.stringify(failed).includes("private error"));
  const repeated=await inspectHindsightBank({listMemories:async()=>({items:rows.slice(0,100),total:101})},"test");
  assert.equal(repeated.status,"invalid-or-changing-pagination");
});

test("Hindsight character capture is opt-in and isolated from owner capture",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE conversations(id TEXT PRIMARY KEY); CREATE TABLE messages(id TEXT PRIMARY KEY,content TEXT); INSERT INTO conversations VALUES('c'); INSERT INTO messages VALUES('u','I love metal'),('a','I like orange');");
  const calls=[],client={health:async()=>({status:"healthy",database:"connected"}),retain:async(bank,items)=>{calls.push({bank,items});return {success:true,items_count:items.length};}};
  const h=createHindsight({db,client});
  const prefs={mode:"hindsight",capture:true,dreams:false,dailyBatches:5,dailyDreams:0};
  try{
    await h.save(prefs);
    assert.equal(h.enqueue({id:"a",content:"I like orange"},"c",true,"mikan-experimental-character"),false);
    await h.save({...prefs,captureCharacter:true});
    assert.equal(h.enqueue({id:"u",content:"I love metal"},"c",true),true);
    assert.equal(h.enqueue({id:"a",content:"I like orange"},"c",true,"mikan-experimental-character"),true);
    await h.save({...prefs,captureCharacter:true,mode:"sqlite"});
    await h.tick({idleMs:70000,consent:true,characterConsent:true});assert.equal(calls.length,0);assert.equal(h.status().queued,2);
    await h.save({...prefs,captureCharacter:true});
    await h.tick({idleMs:70000,consent:true,characterConsent:true});
    await h.tick({idleMs:70000,consent:true,characterConsent:true});
    assert.deepEqual(calls.map(c=>c.bank),["mikan-experimental-user","mikan-experimental-character"]);
    assert.equal(calls[1].items[0].metadata.source,"mikan-character-message");
    assert.match(calls[1].items[0].context,/fictional canon/);
  }finally{db.close();}
});
