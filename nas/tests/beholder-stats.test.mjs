import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {cpuTicks,cpuPercent,memoryBytes,volumeBytes,createBeholderStats,statsToken,normalizeHost} from "../beholder-stats.mjs";
test("kernel metrics, unavailable values and filesystem scope",()=>{
 assert.equal(cpuPercent(cpuTicks("cpu 10 0 10 80 0 0 0 0"),cpuTicks("cpu 30 0 10 160 0 0 0 0")),20);
 assert.equal(cpuPercent(null,null),null);
 assert.deepEqual(memoryBytes("MemTotal: 1000 kB\nMemAvailable: 250 kB\n"),{total:1024000,used:768000});
 assert.equal(memoryBytes("MemTotal: 1000 kB\n"),null);
 assert.deepEqual(volumeBytes({blocks:100,bsize:1024,bfree:30,bavail:25}),{total:102400,used:71680,available:25600});
 assert.equal(volumeBytes({blocks:100,bsize:1024,bfree:200,bavail:25}),null);
});
test("scoped token matches standard HMAC and is not the original credential",()=>{
 const key="01234567890123456789012345678901";
 assert.equal(statsToken(key),createHmac("sha256",key).update("mikan-beholder-stats-v1").digest("hex"));
 assert.notEqual(statsToken(key),key);
});
test("coalesces samples and caches briefly; missing metrics are null",async()=>{
 let calls=0,clock=100;
 const stats=createBeholderStats({read:async path=>{if(path==="/proc/stat"){calls++;return calls%2?"cpu 10 0 10 80":"cpu 30 0 10 160";}if(path==="/proc/uptime")return "42.1 12.0";throw Error("missing");},filesystem:async()=>{throw Error("missing");},wait:async()=>{},now:()=>clock});
 const [a,b]=await Promise.all([stats(),stats()]);assert.equal(a,b);assert.equal(a.cpuPercent,20);assert.equal(a.uptimeSeconds,42);assert.equal(a.memory,null);assert.equal(a.storage,null);assert.equal(calls,2);
 await stats();assert.equal(calls,2);clock+=10000;await stats();assert.equal(calls,4);
});

test("host snapshot is separately timestamped, allowlisted and stale-safe",()=>{
  const raw={schema:1,sampledAt:1000,cpuPercent:15,memory:{total:8,used:3},swap:{total:0,used:0},
    volumes:[{name:"/volume1",total:10,used:4},{name:"bad name",total:10,used:4}],
    raid:[{name:"md2",state:"degraded"}],containers:[{name:"mikan",state:"running",health:"healthy",secret:"never send"}],secret:"no"};
  const h=normalizeHost(raw,152000);
  assert.equal(h.stale,true);assert.equal(h.raid[0].state,"degraded");assert.equal(h.volumes.length,1);
  assert.deepEqual(h.containers,[{name:"mikan",state:"running",health:"healthy"}]);assert.equal(h.secret,undefined);
  assert.equal(normalizeHost({...raw,sampledAt:100000},1000),null);
  assert.equal(normalizeHost(null),null);
});
test("missing host collector does not break legacy launcher response",async()=>{
  const s=createBeholderStats({read:async()=>{throw Error("missing")},filesystem:async()=>null,host:async()=>{throw Error("missing")},wait:async()=>{}});
  const v=await s();assert.equal(v.schema,1);assert.equal(v.scope,"kernel-and-data-filesystem");assert.equal(v.host,null);
});

test("legacy DSM memory fallback excludes cache and marks estimated usage",()=>{
 const legacy="MemTotal: 1000 kB\nMemFree: 100 kB\nBuffers: 20 kB\nCached: 200 kB\nSReclaimable: 50 kB\nShmem: 30 kB\n";
 assert.deepEqual(memoryBytes(legacy),{total:1024000,used:675840,estimated:true});
 assert.equal(memoryBytes("MemTotal: 1000 kB\nMemFree: 200 kB\n"),null);
 assert.deepEqual(memoryBytes(legacy+"MemAvailable: 250 kB\n"),{total:1024000,used:768000});
 assert.deepEqual(normalizeHost({schema:1,sampledAt:1000,memory:memoryBytes(legacy)},1000).memory,{total:1024000,used:675840,estimated:true});
});

test("SMART warnings survive overall pass, stale and unavailable stay explicit",()=>{
 const raw={schema:1,sampledAt:1000,smart:{sampledAt:1000,disks:[{name:"sdb",status:"passed",pending:3,temperatureC:33,serial:"private"},{name:"sda",status:"passed",temperatureC:0}]},network:[{name:"eth0",rxBytesPerSecond:100,txBytesPerSecond:25}]};
 const h=normalizeHost(raw,1000);assert.equal(h.smart.disks[0].warning,true);assert.equal(h.smart.disks[0].serial,undefined);assert.equal(h.smart.disks[1].temperatureC,null);assert.equal(h.smart.disks[1].pending,null);assert.equal(h.network[0].rxBytesPerSecond,100);assert.equal(normalizeHost(raw,422000).smart.stale,true);
});

test("volume descriptions are optional, bounded plain text; mount paths stay stable",()=>{
 const h=normalizeHost({schema:1,sampledAt:1000,volumes:[
  {name:"/volume1",total:10,used:4,description:" Example's Volume "},
  {name:"/volume2",total:10,used:4,description:"Films & Shows"},
  {name:"/volume3",total:10,used:4,description:"bad\nline"},
  {name:"/volume4",total:10,used:4},
  {name:"/volume5",total:10,used:4,description:"x".repeat(200)}
 ]},1000);
 assert.equal(h.volumes[0].name,"/volume1");
 assert.equal(h.volumes[0].description,"Example's Volume");
 assert.equal(h.volumes[1].description,"Films & Shows");
 assert.equal(h.volumes[2].description,undefined);
 assert.equal(h.volumes[3].description,undefined);
 assert.equal(h.volumes[4].description.length,100);
});
