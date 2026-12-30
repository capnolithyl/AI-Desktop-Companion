import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,writeFileSync,chmodSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {createSentinel} from "./sentinel.mjs";
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),"sentinel-")),file=join(dir,"key"),db=new DatabaseSync(join(dir,"db"));
  writeFileSync(file,"a".repeat(64),{mode:0o600});
  let time=1000;
  const make=()=>createSentinel({db,tokenFile:file,now:()=>time});
  const report=(status="healthy",extra={})=>({version:1,id:randomUUID(),time:time++,status,width:status==="degraded"?4:16,speed:32,busy:status==="idle_or_unknown"?0:80,expected_width:16,expected_speed:32,...extra});
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  return {make,report,file,advance:n=>time+=n};
}
test("separate secret, mode and rotation",t=>{
  const f=fixture(t),s=f.make();
  assert.equal(s.authorized("Bearer "+"a".repeat(64)),true);
  assert.equal(s.authorized("Bearer "+"b".repeat(64)),false);
  chmodSync(f.file,0o644);assert.equal(s.enabled(),false);
  chmodSync(f.file,0o600);writeFileSync(f.file,"b".repeat(64));assert.equal(s.authorized("Bearer "+"b".repeat(64)),true);
});
test("schema rejects malformed, idle degraded and future",t=>{
  const f=fixture(t),s=f.make();
  for(const r of [f.report("degraded",{busy:0}),f.report("healthy",{width:4}),f.report("healthy",{extra:1}),f.report("healthy",{time:99999})])assert.equal(s.ingest(r),400);
});
test("persistent fault, no duplicate event, idle never clears, recovery",t=>{
  const f=fixture(t);let s=f.make(),r=f.report("degraded");
  assert.equal(s.ingest(r),201);assert.equal(s.ingest(r),201);assert.equal(s.ingest({...r,width:8}),409);
  assert.equal(s.view().event.id,r.id);s=f.make();
  s.ingest(f.report("degraded"));s.ingest(f.report("idle_or_unknown"));
  assert.equal(s.view().event.id,r.id);assert.equal(s.view().incident.since,r.time);
  const recovery=f.report();s.ingest(recovery);assert.equal(s.view().incident,null);assert.equal(s.view().event.kind,"recovered");
  s.ingest(f.report());assert.equal(s.view().event.id,recovery.id);
});
test("stale and out of order reports cannot mutate incident",t=>{
  const f=fixture(t),s=f.make(),bad=f.report("degraded");
  f.advance(500);s.ingest(bad);assert.equal(s.view().fresh,false);assert.equal(s.view().incident,null);
  const good=f.report();s.ingest(good);s.ingest(f.report("degraded",{time:good.time-1}));
  assert.equal(s.view().latest.id,good.id);assert.equal(s.view().incident,null);
  f.advance(181);assert.equal(s.view().fresh,false);
});
test("bounded history and fresh fault survives restart with idle sample",t=>{
  const f=fixture(t),s=f.make();
  const alert=f.report("degraded");s.ingest(alert);
  for(let i=0;i<1445;i++)s.ingest(f.report("idle_or_unknown"));
  const restored=f.make();
  assert.equal(restored.view().incident.since,alert.time);
  assert.equal(restored.view().event.id,alert.id);
  assert.equal(restored.view().fresh,true);
});
