import {createHmac} from "node:crypto";
import {readFile,statfs,open} from "node:fs/promises";

export const statsToken=key=>createHmac("sha256",key).update("mikan-beholder-stats-v1").digest("hex");
export function cpuTicks(text){
  const match=/^cpu\s+([^\n]+)/m.exec(text);
  if(!match)return null;
  const n=match[1].trim().split(/\s+/).slice(0,8).map(Number);
  if(n.length<4||n.some(v=>!Number.isSafeInteger(v)||v<0))return null;
  return {total:n.reduce((a,b)=>a+b,0),idle:n[3]+(n[4]??0)};
}
export function cpuPercent(a,b){
  if(!a||!b)return null;
  const total=b.total-a.total,idle=b.idle-a.idle;
  return total>0&&idle>=0&&idle<=total?Math.round(1000*(total-idle)/total)/10:null;
}
export function memoryBytes(text){
  const fields={};
  for(const line of text.split("\n")){const m=/^(\w+):\s+(\d+)\s+kB\s*$/.exec(line);if(m)fields[m[1]]=Number(m[2])*1024;}
  const total=fields.MemTotal;
  if(!Number.isSafeInteger(total)||total<=0)return null;
  let available=fields.MemAvailable,estimated=false;
  // Older DSM kernels may not export MemAvailable. Approximate it conservatively.
  if(available===undefined&&["MemFree","Buffers","Cached"].every(k=>Number.isSafeInteger(fields[k]))){
    available=Math.max(0,Math.min(total,fields.MemFree+fields.Buffers+fields.Cached+(fields.SReclaimable??0)-(fields.Shmem??0)));
    estimated=true;
  }
  return Number.isSafeInteger(available)&&available>=0&&available<=total?{total,used:total-available,...(estimated?{estimated:true}:{})}:null;
}
export function volumeBytes(s){
  if(!s)return null;
  const total=s.blocks*s.bsize,free=s.bfree*s.bsize,available=s.bavail*s.bsize;
  if(![total,free,available].every(Number.isSafeInteger)||total<=0||available<0||free<available||free>total)return null;
  return {total,used:total-free,available};
}
const quiet=async fn=>{try{return await fn();}catch{return null;}};
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const usage=v=>integer(v?.total)&&integer(v?.used)&&v.used<=v.total?{total:v.total,used:v.used}:null;
const name=v=>typeof v==="string"&&/^[A-Za-z0-9_.\/-]{1,100}$/.test(v)?v:null;
const description=v=>{
  if(typeof v!=="string")return null;
  const s=v.trim();
  return s&&!/[\p{C}\p{Zl}\p{Zp}]/u.test(s)?Array.from(s).slice(0,100).join(""):null;
};
const list=(v,fn)=>Array.isArray(v)?v.slice(0,32).map(fn).filter(Boolean):null;
const state=(v,allowed)=>allowed.includes(v)?v:"unknown";
const count=v=>integer(v)?v:null;
export function normalizeSmart(v,now){
  if(!integer(v?.sampledAt)||v.sampledAt>now+30000)return null;
  return {sampledAt:v.sampledAt,stale:now-v.sampledAt>420000,disks:list(v.disks,x=>{
    if(typeof x?.name!=="string"||!/^sd[a-z]$/.test(x.name))return null;
    const temperatureC=integer(x.temperatureC)&&x.temperatureC>0&&x.temperatureC<=100?x.temperatureC:null;
    const disk={name:x.name,status:state(x.status,["passed","failed","standby","unknown"]),temperatureC,
      powerOnHours:count(x.powerOnHours),reallocated:count(x.reallocated),pending:count(x.pending),
      uncorrectable:count(x.uncorrectable),crcErrors:count(x.crcErrors)};
    return {...disk,warning:[disk.pending,disk.reallocated,disk.uncorrectable].some(v=>v!==null&&v>0)};
  })};
}
export function normalizeHost(v,now=Date.now()){
  if(v?.schema!==1||!integer(v.sampledAt)||v.sampledAt>now+30000)return null;
  return {sampledAt:v.sampledAt,stale:now-v.sampledAt>150000,
    cpuPercent:typeof v.cpuPercent==="number"&&v.cpuPercent>=0&&v.cpuPercent<=100?v.cpuPercent:null,
    memory:usage(v.memory)?{...usage(v.memory),...(v.memory.estimated===true?{estimated:true}:{})}:null,swap:usage(v.swap),uptimeSeconds:integer(v.uptimeSeconds)?v.uptimeSeconds:null,
    smart:normalizeSmart(v.smart,now),
    network:list(v.network,x=>{const n=name(x?.name);return n&&integer(x.rxBytesPerSecond)&&integer(x.txBytesPerSecond)?{name:n,rxBytesPerSecond:x.rxBytesPerSecond,txBytesPerSecond:x.txBytesPerSecond}:null;}),
    volumes:list(v.volumes,x=>{const n=name(x?.name),u=usage(x),d=description(x?.description);return n&&u?{name:n,...u,...(d?{description:d}:{})}:null;}),
    raid:list(v.raid,x=>{const n=name(x?.name);return n?{name:n,state:state(x.state,["healthy","degraded","recovering","unknown"])}:null;}),
    containers:list(v.containers,x=>{const n=name(x?.name);return n?{name:n,state:state(x.state,["running","exited","paused","restarting","created","dead","removing"]),health:state(x.health,["healthy","unhealthy","starting","unknown"])}:null;})};
}
async function readHost(){
  const h=await open("/data/beholder-health.json","r");
  try {
    const b=Buffer.alloc(65537);
    const {bytesRead}=await h.read(b,0,b.length,0);
    if(bytesRead>65536)return null;
    return JSON.parse(b.subarray(0,bytesRead).toString("utf8"));
  }finally{await h.close();}
}
export function createBeholderStats({read=path=>readFile(path,"utf8"),filesystem=()=>statfs("/data"),host=readHost,wait=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now}={}){
  let cached=null,pending=null;
  async function sample(){
    const [first,memory,uptime,storage,hostData]=await Promise.all([
      quiet(async()=>cpuTicks(await read("/proc/stat"))),
      quiet(async()=>memoryBytes(await read("/proc/meminfo"))),
      quiet(async()=>{const n=Number((await read("/proc/uptime")).trim().split(/\s+/)[0]);return Number.isFinite(n)&&n>=0?Math.floor(n):null;}),
      quiet(async()=>volumeBytes(await filesystem())),quiet(host)
    ]);
    await wait(180);
    const second=await quiet(async()=>cpuTicks(await read("/proc/stat")));
    const sampledAt=now();
    return {schema:1,sampledAt,scope:"kernel-and-data-filesystem",cpuPercent:cpuPercent(first,second),memory,storage,uptimeSeconds:uptime,host:normalizeHost(hostData,sampledAt)};
  }
  return async function stats(){
    if(cached&&now()-cached.sampledAt>=0&&now()-cached.sampledAt<10000)return cached;
    if(!pending)pending=sample().then(v=>(cached=v)).finally(()=>{pending=null;});
    return pending;
  };
}
