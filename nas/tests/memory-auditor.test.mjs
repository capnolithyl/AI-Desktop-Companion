import test from "node:test";
import assert from "node:assert/strict";
import {openStore} from "../storage.mjs";
import {createMemoryAuditor,validateDecisions} from "../memory-auditor.mjs";
import {ownerRetainItem} from "../hindsight.mjs";
import {OWNER_BANK,CHARACTER_BANK} from "../hindsight-import.mjs";
import {makeServer} from "../server.mjs";

function fixture(now=Date.now){
  const store=openStore(":memory:"),chat=store.newConversation();
  store.append(chat.id,"assistant","How is the new kitten?");
  const source=store.append(chat.id,"user","The kitten is a tiny criminal, haha. She knocks over cups.");
  const document=ownerRetainItem(source);
  const fact={id:"fact-1",fact_type:"world",text:"The kitten commits crimes.",document_id:document.document_id,mentioned_at:document.timestamp,state:"valid",metadata:document.metadata};
  const observation={id:"observation-1",fact_type:"observation",text:"The owner's kitten is a criminal.",source_memory_ids:[fact.id],state:"valid"};
  const rows=[fact,observation],writes=[];
  let selected="local",mode="hindsight";
  const client={listMemories:async(bank,{offset,limit})=>{const list=bank===OWNER_BANK?rows:[];return {total:list.length,items:list.slice(offset,offset+limit)};},getMemory:async(_bank,id)=>rows.find(r=>r.id===id),curationSupported:async()=>true,curate:async(bank,id,patch)=>{writes.push({bank,id,patch});Object.assign(rows.find(r=>r.id===id),patch);}};
  const hindsight={client,backend:()=>selected,config:()=>({mode}),isWorking:()=>false,isSwitching:()=>false,status:()=>({}),tick:async()=>{}};
  const auditor=createMemoryAuditor({db:store.db,hindsight,now});
  return {store,source,fact,observation,writes,hindsight,auditor,switchTo:v=>{selected=v;},setMode:v=>{mode=v;}};
}
const decision=(r,action="keep")=>({id:r.id,fingerprint:r.fingerprint,action,reason:action==="correct"?"Figurative wording":"Checked evidence",evidence:action==="correct"?"She knocks over cups.":"",correction:action==="correct"?"The kitten knocks over cups.":""});
const reply=(b,action="correct")=>({schema:"mikan-memory-audit-decisions",version:1,batchId:b.batchId,backend:b.backend,decisions:b.records.map(r=>decision(r,r.id==="fact-1"?action:"review"))});
test("external audit preserves source attribution, validates exact decisions and requires approval",async()=>{
  const f=fixture();try{
    assert.equal(f.auditor.settings().enabled,false);
    const b=await f.auditor.exportBatch();assert.equal(b.records.length,2);
    assert.equal(b.records[0].id,"fact-1");
    assert.equal(b.records[0].evidence.at(-1).role,"user");
    assert.match(b.records[0].evidence.at(-1).text,/tiny criminal/);
    assert.equal(b.records[1].sources[0].id,"fact-1");
    assert.equal((await f.auditor.exportBatch()).batchId,b.batchId);
    await assert.rejects(f.auditor.importBatch({...reply(b),batchId:"other"}),/outstanding batch/);
    assert.throws(()=>validateDecisions(b,{decisions:[decision(b.records[0]),decision(b.records[1],"correct")]}),/raw fact/);
    const invalid=reply(b);invalid.decisions[0].evidence="made up evidence";await assert.rejects(f.auditor.importBatch(invalid),/exact original-speaker/);
    await f.auditor.importBatch(reply(b));assert.equal(f.writes.length,0);
    assert.equal(f.auditor.status().pending,2);
    const correction=f.auditor.status().findings.find(x=>x.action==="correct");
    const req={action:"approve",items:[{bank:correction.bank,id:correction.id,reviewHash:correction.record.reviewHash}]};
    await assert.rejects(f.auditor.resolve(req),/Explicit approval/);
    assert.equal((await f.auditor.resolve({...req,confirm:true})).results[0].status,"applied");
    assert.deepEqual(f.writes,[{bank:OWNER_BANK,id:"fact-1",patch:{text:"The kitten knocks over cups."}}]);
    assert.equal(f.auditor.status().pending,1);
  }finally{f.store.db.close();}
});
test("auditor refuses stale source edits and prevents applying across banks/backends",async()=>{
  const f=fixture();try{
    const b=await f.auditor.exportBatch();await f.auditor.importBatch(reply(b));
    const finding=f.auditor.status().findings.find(x=>x.action==="correct");
    const req={action:"approve",confirm:true,items:[{bank:finding.bank,id:finding.id,reviewHash:finding.record.reviewHash}]};
    f.switchTo("legacy");assert.equal(f.auditor.status().pending,0);assert.equal((await f.auditor.resolve(req)).results[0].status,"stale");
    f.switchTo("local");f.store.db.prepare("UPDATE messages SET content=? WHERE id=?").run("Edited source",f.source.id);
    assert.equal((await f.auditor.resolve(req)).results[0].status,"stale-source");assert.equal(f.writes.length,0);
  }finally{f.store.db.close();}
});
test("idle auditor is opt-in, paused during export, persists progress and limits calls",async()=>{
  const f=fixture();try{
    let calls=0;const generate=async args=>{calls++;const {records}=JSON.parse(args.history[0].content);return JSON.stringify({decisions:records.map(r=>decision(r))});};
    await f.auditor.tick(generate);assert.equal(calls,0);
    assert.throws(()=>f.auditor.save({enabled:true,provider:"groq",dailyBatches:1}),/explicitly approve/);
    f.auditor.save({enabled:true,provider:"groq",dailyBatches:1,consent:true});
    await f.auditor.exportBatch();await f.auditor.tick(generate);assert.equal(calls,0);
    f.auditor.cancelBatch();await f.auditor.tick(generate);assert.equal(calls,1);assert.equal(f.auditor.status().reviewed,2);
    const restarted=createMemoryAuditor({db:f.store.db,hindsight:f.hindsight});await restarted.tick(generate);assert.equal(calls,1);assert.equal(restarted.status().reviewed,2);
    f.setMode("sqlite");assert.equal(restarted.eligible(),false);
  }finally{f.store.db.close();}
});
test("audit routes require owner key and active backend; export does not send to provider",async()=>{
  const f=fixture(),key="synthetic-owner-key-0123456789-123456789";
  const server=makeServer({store:f.store,key,config:{provider:"nvidia",model:"test",key:"synthetic-provider-key"},hindsight:f.hindsight,generate:async()=>{throw Error("No cloud calls expected");}});
  try{await new Promise(r=>server.listen(0,"127.0.0.1",r));const url="http://127.0.0.1:"+server.address().port+"/api/hindsight/audit",headers={Authorization:"Bearer "+key,"Content-Type":"application/json"};
    assert.equal((await fetch(url)).status,401);
    assert.equal((await fetch(url,{method:"POST",headers,body:JSON.stringify({backend:"legacy",action:"export"})})).status,409);
    const result=await fetch(url,{method:"POST",headers,body:JSON.stringify({backend:"local",action:"export"})});
    assert.equal(result.status,200);const b=await result.json();assert.equal(b.records.length,2);assert.equal(f.writes.length,0);
    const req=body=>fetch(url,{method:"POST",headers,body:JSON.stringify({backend:"local",...body})});
    const imported=await req({action:"import",file:reply(b)});assert.equal(imported.status,200);
    const review=(await imported.json()).findings.find(x=>x.action==="correct");
    const resolved=await req({action:"resolve",resolution:"approve",confirm:true,items:[{bank:review.bank,id:review.id,reviewHash:review.record.reviewHash}]});
    assert.equal(resolved.status,200);assert.equal((await resolved.json()).results[0].status,"applied");
    assert.equal(f.writes.length,1);
    f.setMode("sqlite");assert.equal((await fetch(url,{headers})).status,409);
  }finally{await new Promise(r=>server.close(r));f.store.db.close();}
});

test("Nemotron is the default independent reviewer; failed audits retry after an hour across restart",async()=>{
  let clock=Date.UTC(2026,10,29,7);
  const f=fixture(()=>clock);
  try{
    assert.equal(f.auditor.settings().provider,"nvidia");
    f.auditor.save({enabled:true,provider:"nvidia",dailyBatches:3,consent:true});
    let calls=0;
    await assert.rejects(f.auditor.tick(async args=>{calls++;assert.equal(args.maxTokens,8192);throw Object.assign(Error("Provider unavailable"),{upstreamStatus:503});}),/Provider unavailable/);
    assert.equal(f.auditor.status().reviewed,0);
    assert.equal(f.auditor.status().batchesToday,1);
    assert.equal(f.auditor.status().nextAttemptAt,clock+3600000);
    const restarted=createMemoryAuditor({db:f.store.db,hindsight:f.hindsight,now:()=>clock});
    const generate=async args=>{calls++;return JSON.stringify({decisions:JSON.parse(args.history[0].content).records.map(r=>decision(r))});};
    clock+=3599999;
    assert.equal(restarted.eligible(),false);
    await restarted.tick(generate);assert.equal(calls,1);
    clock++;
    assert.equal(restarted.eligible(),true);
    await restarted.tick(generate);assert.equal(calls,2);
    assert.equal(restarted.status().reviewed,2);
    assert.equal(restarted.status().batchesToday,2);
    assert.equal(restarted.status().nextAttemptAt,null);
    assert.deepEqual(f.store.db.prepare("SELECT status FROM nas_audit_runs ORDER BY rowid").all().map(r=>r.status),["failed","done"]);
    assert.equal(f.writes.length,0);
  }finally{f.store.db.close();}
});

test("Arli-only auditor overrides a legacy reviewer without deleting findings or enabling capture",async()=>{
  const f=fixture();try{
    f.auditor.save({enabled:true,provider:"nvidia",dailyBatches:3,consent:true});
    const locked=createMemoryAuditor({db:f.store.db,hindsight:f.hindsight,providerLock:"arli"});
    assert.equal(locked.settings().provider,"arli");
    assert.equal(locked.settings().enabled,true);
    assert.throws(()=>locked.save({enabled:true,provider:"groq",dailyBatches:3,consent:true}),/Choose a reviewer/);
    locked.save({enabled:true,provider:"arli",dailyBatches:3,consent:true});
    await locked.tick(async args=>{assert.equal(args.maxTokens,8192);return JSON.stringify({decisions:JSON.parse(args.history[0].content).records.map(r=>decision(r))});});
    assert.equal(locked.status().reviewed,2);assert.equal(f.writes.length,0);
    assert.equal(createMemoryAuditor({db:f.store.db,hindsight:f.hindsight}).settings().provider,"arli");
  }finally{f.store.db.close();}
});
