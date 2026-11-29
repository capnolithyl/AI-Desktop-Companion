import {createHmac} from "node:crypto";
import {readFile,statfs} from "node:fs/promises";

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
  const total=fields.MemTotal,available=fields.MemAvailable;
  return Number.isSafeInteger(total)&&total>0&&Number.isSafeInteger(available)&&available>=0&&available<=total?{total,used:total-available}:null;
}
export function volumeBytes(s){
  if(!s)return null;
  const total=s.blocks*s.bsize,free=s.bfree*s.bsize,available=s.bavail*s.bsize;
  if(![total,free,available].every(Number.isSafeInteger)||total<=0||available<0||free<available||free>total)return null;
  return {total,used:total-free,available};
}
const quiet=async fn=>{try{return await fn();}catch{return null;}};
export function createBeholderStats({read=path=>readFile(path,"utf8"),filesystem=()=>statfs("/data"),wait=ms=>new Promise(r=>setTimeout(r,ms)),now=Date.now}={}){
  let cached=null,pending=null;
  async function sample(){
    const [first,memory,uptime,storage]=await Promise.all([
      quiet(async()=>cpuTicks(await read("/proc/stat"))),
      quiet(async()=>memoryBytes(await read("/proc/meminfo"))),
      quiet(async()=>{const n=Number((await read("/proc/uptime")).trim().split(/\s+/)[0]);return Number.isFinite(n)&&n>=0?Math.floor(n):null;}),
      quiet(async()=>volumeBytes(await filesystem()))
    ]);
    await wait(180);
    const second=await quiet(async()=>cpuTicks(await read("/proc/stat")));
    return {schema:1,sampledAt:now(),scope:"kernel-and-data-filesystem",cpuPercent:cpuPercent(first,second),memory,storage,uptimeSeconds:uptime};
  }
  return async function stats(){
    if(cached&&now()-cached.sampledAt>=0&&now()-cached.sampledAt<10000)return cached;
    if(!pending)pending=sample().then(v=>(cached=v)).finally(()=>{pending=null;});
    return pending;
  };
}
