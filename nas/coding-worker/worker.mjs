// Run on the workstation as an unprivileged user; never expose a Podman socket.
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {timingSafeEqual} from "node:crypto";
import {pathToFileURL} from "node:url";
import {CODING_LIMITS as L,jobId,artifactFiles,artifactPaths,codingError} from "../coding-contract.mjs";
const podman="/usr/bin/podman";
const safeEnv=()=>Object.fromEntries(["HOME","PATH","USER","LOGNAME","XDG_RUNTIME_DIR","XDG_CONFIG_HOME","XDG_DATA_HOME","DBUS_SESSION_BUS_ADDRESS","LANG"].filter(k=>process.env[k]).map(k=>[k,process.env[k]]));
export function podmanRun(args,{input="",timeout= L.commandMs,max=24000}={}){
  return new Promise((resolve,reject)=>{
    const child=spawn(podman,args,{env:safeEnv(),stdio:["pipe","pipe","pipe"]});
    let out=[],err=[],size=0,truncated=false,timedOut=false,settled=false;
    const append=where=>chunk=>{const keep=Math.min(chunk.length,Math.max(0,max-size));if(keep)where.push(chunk.subarray(0,keep));size+=keep;if(keep<chunk.length)truncated=true;};
    child.stdout.on("data",append(out));child.stderr.on("data",append(err));child.stdin.on("error",()=>{});
    const timer=setTimeout(()=>{timedOut=true;child.kill("SIGKILL");},timeout);
    child.once("error",()=>{if(!settled){settled=true;clearTimeout(timer);reject(codingError("Podman unavailable",503));}});
    child.once("close",code=>{if(!settled){settled=true;clearTimeout(timer);resolve({exitCode:code??-1,stdout:Buffer.concat(out).toString("utf8"),stderr:Buffer.concat(err).toString("utf8"),truncated,timedOut});}});
    child.stdin.end(input);
  });
}
export function containerArgs(name,image){
  return ["run","--detach","--rm","--name",name,"--label","io.mikan.coding=1","--pull=never","--network=none","--read-only","--read-only-tmpfs=false","--image-volume=ignore","--http-proxy=false","--env-host=false","--pid=private","--ipc=private","--uts=private","--cap-drop=ALL","--security-opt=no-new-privileges","--user=65534:65534","--pids-limit=128","--memory=2g","--memory-swap=2g","--cpus=2","--ulimit=core=0:0","--ulimit=fsize=16777216:16777216","--log-driver=none","--timeout=1080","--tmpfs=/workspace:rw,exec,nosuid,nodev,size=128m,mode=1777","--tmpfs=/tmp:rw,exec,nosuid,nodev,size=512m,mode=1777","--workdir=/workspace","--env=HOME=/tmp","--env=XDG_CACHE_HOME=/tmp/cache","--env=BLOOD_DB=/tmp/blood-db","--entrypoint=/usr/bin/sleep",image,"1080"];
}
// Trusted Python only, on the read-only image. Open every component relative to a directory fd;
// never follow symlinks or read devices/FIFOs. Bytes are still untrusted until owner review.
const snapshotProgram=`
import os,sys,json,stat
paths=json.load(sys.stdin)
root=os.open("/workspace",os.O_DIRECTORY)
files=[];total=0
for path in paths:
    parts=path.split("/")
    fd=os.dup(root)
    try:
        for component in parts[:-1]:
            nextfd=os.open(component,os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd)
            os.close(fd);fd=nextfd
        f=os.open(parts[-1],os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
        try:
            if not stat.S_ISREG(os.fstat(f).st_mode): raise ValueError("Not a regular file")
            with os.fdopen(os.dup(f),"rb") as stream: data=stream.read(65537)
            total+=len(data)
            if total>65536: raise ValueError("Artifact too large")
            files.append({"path":path,"content":data.decode("utf-8")})
        finally: os.close(f)
    finally: os.close(fd)
print(json.dumps(files,ensure_ascii=False))
`;
const seedProgram=`
import os,sys,json
for f in json.load(sys.stdin):
    path="/workspace/"+f["path"]
    os.makedirs(os.path.dirname(path),exist_ok=True)
    with open(path,"x",encoding="utf-8") as out: out.write(f["content"])
`;
const ok=(r,msg)=>{if(r.exitCode!==0||r.timedOut||r.truncated)throw codingError(msg,503);return r;};
export function createWorker({key,image,run=podmanRun,now=Date.now,checkMounts=()=>{const p=join(process.env.XDG_CONFIG_HOME||join(process.env.HOME,".config"),"containers","mounts.conf");if(readFileSync(p,"utf8").split("\n").some(line=>line.trim()&&!line.trim().startsWith("#")))throw Error("Default mounts forbidden");}}){
  if(typeof key!=="string"||key.length<32||!/^sha256:[a-f0-9]{64}$/.test(image))throw Error("A dedicated key and immutable local image ID are required");
  let job=null;const stopped=new Map();
  const equal=value=>{const a=Buffer.from(value??""),b=Buffer.from("Bearer "+key);return a.length===b.length&&timingSafeEqual(a,b);};
  const remove=async j=>{if(!j)return;j.stopping=true;clearTimeout(j.lease);if(!j.cleanup)j.cleanup=(async()=>{try{const r=await run(["rm","-f","--ignore",j.name],{timeout:15000});ok(r,"Container cleanup failed");if(job===j)job=null;}catch(e){j.cleanup=null;throw e;}})();return j.cleanup;};
  const lease=j=>{j.lease=setTimeout(()=>void remove(j).catch(()=>{}),L.wallMs+30000);j.lease.unref();};
  function requireJob(id){if(!job||job.id!==id||job.stopping)throw codingError("No active matching sandbox",409);return job;}
  async function action(path,body){
    if(path==="/health")return {ready:true,busy:!!job};
    if(!jobId(body?.id))throw codingError("Invalid task ID");
    if(path==="/start"){
      for(const [id,expiry] of stopped)if(expiry<now())stopped.delete(id);
      if(stopped.has(body.id))throw codingError("Task stopped",409);
      if(job)throw codingError("Sandbox already occupied",409);
      try{checkMounts();}catch{throw codingError("An empty rootless mounts.conf is required",503);}
      const files=body.files?.length?artifactFiles(body.files):[];
      const j={id:body.id,name:"mikan-coding-"+body.id,started:now(),starting:true,stopping:false,active:false};job=j;lease(j);
      try{
        const info=ok(await run(["info","--format","{{.Host.Security.Rootless}}"],{timeout:10000}),"Cannot inspect Podman");
        if(info.stdout.trim()!=="true")throw codingError("Rootless Podman required",503);
        ok(await run(containerArgs(j.name,image),{timeout:30000}),"Could not start isolated container");
        if(j.stopping||job!==j){await run(["rm","-f","--ignore",j.name],{timeout:15000});throw codingError("Task stopped",409);}
        if(files.length)ok(await run(["exec","-i",j.name,"/usr/bin/python3","-I","-c",seedProgram],{input:JSON.stringify(files)}),"Could not restore source checkpoint");
        j.starting=false;return {ready:true};
      }catch(e){await remove(j).catch(()=>{});throw e;}
    }
    if(path==="/stop"){if(stopped.size>=100)stopped.delete(stopped.keys().next().value);stopped.set(body.id,now()+L.wallMs+120000);if(job?.id===body.id)await remove(job);return {stopped:true};}
    const j=requireJob(body.id);
    if(j.starting||j.active)throw codingError("Sandbox command already active",409);
    j.active=true;
    try{
      if(path==="/run"){
        if(typeof body.command!=="string"||!body.command.trim()||body.command.length>12000||body.command.includes("\0"))throw codingError("Invalid command");
        const r=await run(["exec",j.name,"/bin/sh","-c",body.command],{timeout:L.commandMs,max:24000});
        if(r.timedOut){await remove(j);throw codingError("Command timed out; sandbox removed",408);}
        return {exitCode:r.exitCode,stdout:r.stdout.slice(0,L.outputChars),stderr:r.stderr.slice(0,L.outputChars),truncated:r.truncated||r.stdout.length>L.outputChars||r.stderr.length>L.outputChars};
      }
      if(path==="/snapshot"){
        const paths=artifactPaths(body.paths);
        const r=ok(await run(["exec","-i",j.name,"/usr/bin/python3","-I","-c",snapshotProgram],{input:JSON.stringify(paths),max:500000,timeout:15000}),"Could not read source snapshot");
        return {files:artifactFiles(JSON.parse(r.stdout))};
      }
      throw codingError("Unknown operation",404);
    }finally{j.active=false;}
  }
  const server=createServer(async(req,res)=>{
    const send=(status,value)=>{res.writeHead(status,{"Content-Type":"application/json","Cache-Control":"no-store"});res.end(JSON.stringify(value));};
    if(!equal(req.headers.authorization))return send(401,{error:"Unauthorized"});
    const path=req.url;
    if(!((req.method==="GET"&&path==="/health")||(req.method==="POST"&&["/start","/stop","/run","/snapshot"].includes(path))))return send(404,{error:"Not found"});
    try{let body={},size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>500000)throw codingError("Request too large",413);chunks.push(chunk);}if(chunks.length)body=JSON.parse(Buffer.concat(chunks).toString("utf8"));send(200,await action(path,body));}
    catch(e){send(e.status||500,{error:e.status?e.message:"Sandbox operation failed"});}
  });
  server.requestTimeout=20000;server.headersTimeout=10000;server.keepAliveTimeout=3000;
  return {server,action,shutdown:()=>remove(job)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const worker=createWorker({key:process.env.MIKAN_CODING_WORKER_KEY,image:process.env.MIKAN_CODING_IMAGE});
  worker.server.listen(Number(process.env.MIKAN_CODING_PORT||8177),"127.0.0.1");
  for(const signal of ["SIGINT","SIGTERM"])process.once(signal,async()=>{try{await worker.shutdown();}finally{worker.server.close(()=>process.exit(0));}});
}
