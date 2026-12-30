import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {randomUUID,generateKeyPairSync} from "node:crypto";
import {mkdtempSync,writeFileSync,rmSync,mkdirSync,symlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {createCodingSandbox,codingWorkerClient} from "../coding-sandbox.mjs";
import {artifactFiles,artifactDigest,codingBudget,CODING_LIMITS} from "../coding-contract.mjs";
import {createWorker,containerArgs,autoSnapshotProgram} from "../coding-worker/worker.mjs";
import {codingPublisher} from "../coding-publish.mjs";
const config={localInference:true,provider:"custom",localEngine:"radiance",model:"test"};
const files=[{path:"demo/main.blood",content:"fn main() {}"}];
const call=(name,args)=>({content:"",toolCalls:[{id:randomUUID(),type:"function",function:{name,arguments:JSON.stringify(args)}}]});
const done=async lab=>{for(let i=0;i<100&&lab.status().activeId;i++)await new Promise(r=>setTimeout(r,5));assert.equal(lab.status().activeId,null);};
test("validates snapshots and fixed private origin",()=>{
  for(const path of ["../secret","/etc/passwd","a/.git/config","a/../x","a/target/file"])assert.throws(()=>artifactFiles([{path,content:"x"}]));
  assert.throws(()=>artifactFiles([{path:"a",content:"x"},{path:"a/b",content:"y"}]));
  assert.throws(()=>artifactFiles([{path:"x",content:"x".repeat(65537)}]));
  assert.equal(artifactDigest(files),artifactDigest([...files]));
  assert.throws(()=>codingWorkerClient({url:"http://example.com",key:"a".repeat(32)}));
});
test("iterates on failure, saves exact source, resumes, approval only once",async()=>{
  const db=new DatabaseSync(":memory:");let n=0,pubs=0;const operations=[];
  const lab=createCodingSandbox({db,worker:async(p,b)=>{operations.push([p,b]);return p==="/health"?{protocol:2}:p==="/run"?{exitCode:n===1?1:0,stdout:"test",stderr:""}:p==="/snapshot"?{files,...(b.paths?{}:{omitted:0,limited:false})}:{};},publisher:{repository:"owner/mikan-coding-sandbox",publish:async()=>{pubs++;return {url:"https://github.com/owner/mikan-coding-sandbox/pull/1"};}},requestModel:async()=>{n++;return [call("run_command",{command:"false"}),call("run_command",{command:"true"}),call("checkpoint",{paths:[files[0].path],summary:"checkpoint"}),call("finish",{paths:[files[0].path],summary:"tested"})][Math.min(n-1,3)];}});
  assert.throws(()=>lab.start({task:"x"},{...config,localInference:false}));
  const {id}=lab.start({task:"make an example"},config);
  assert.throws(()=>lab.start({task:"other"},config));
  await done(lab);const job=lab.get(id);
  assert.equal(job.state,"review");assert.deepEqual(job.files,files);
  assert.deepEqual(job.events.filter(x=>x.kind==="result").map(x=>x.exitCode),[1,0]);
  await assert.rejects(lab.publish(id,"wrong"));assert.equal(pubs,0);
  await lab.publish(id,job.digest);await assert.rejects(lab.publish(id,job.digest));assert.equal(pubs,1);
  lab.start({task:"continue",resumeId:id},config);await done(lab);
  assert.deepEqual(operations.filter(x=>x[0]==="/start")[1][1].files,files);
  db.close();
});
test("cancellation aborts inference and independently cleans workspace",async()=>{
  const db=new DatabaseSync(":memory:");let started,stops=0;const ready=new Promise(r=>started=r);
  const lab=createCodingSandbox({db,worker:async(p)=>{if(p==="/stop")stops++;return p==="/health"?{protocol:2}:{};},requestModel:async({signal})=>{started();return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));}});
  const {id}=lab.start({task:"cancel"},config);await ready;lab.stop(id);await done(lab);
  assert.equal(lab.get(id).state,"stopped");assert.ok(stops>=1);db.close();
});
test("restart preserves checkpoint and never retries uncertain publication",()=>{
  const db=new DatabaseSync(":memory:");const opts={db,worker:null,requestModel:()=>{}};
  createCodingSandbox(opts);const id=randomUUID();
  db.prepare("INSERT INTO nas_coding_job VALUES(?,?,?)").run(id,1,JSON.stringify({id,state:"running",publishState:"publishing",files,events:[]}));
  const lab=createCodingSandbox(opts);assert.equal(lab.get(id).state,"interrupted");assert.equal(lab.get(id).publishState,"uncertain");assert.deepEqual(lab.get(id).files,files);db.close();
});
test("worker requires auth and rootless and keeps model command in podman exec",async()=>{
  const key="k".repeat(32),image="sha256:"+"a".repeat(64),seen=[];
  const run=async(args)=>{seen.push(args);return {exitCode:0,stdout:args[0]==="info"?"true":args.includes("/usr/bin/python3")?JSON.stringify(files):"",stderr:""};};
  const worker=createWorker({key,image,run,checkMounts:()=>{}});const id=randomUUID();
  await new Promise(r=>worker.server.listen(0,"127.0.0.1",r));
  try{
    assert.equal((await fetch("http://127.0.0.1:"+worker.server.address().port+"/health")).status,401);
    await worker.action("/start",{id,files:[]});
    const args=containerArgs("sandbox",image);for(const flag of ["--network=none","--read-only","--cap-drop=ALL","--user=65534:65534","--memory=2g","--pull=never"])assert.ok(args.includes(flag));
    await worker.action("/run",{id,command:"echo hi; touch /tmp/test"});
    assert.deepEqual(seen.at(-1),["exec","mikan-coding-"+id,"/bin/bash","-o","pipefail","-c","echo hi; touch /tmp/test"]);
    await assert.rejects(worker.action("/snapshot",{id,paths:["../secret"]}));
    assert.deepEqual((await worker.action("/snapshot",{id,paths:[files[0].path]})).files,files);
    await worker.action("/stop",{id});await assert.rejects(worker.action("/start",{id,files:[]}));
  }finally{await worker.shutdown();await new Promise(r=>worker.server.close(r));}
  const bad=createWorker({key,image,checkMounts:()=>{},run:async()=>({exitCode:0,stdout:"false",stderr:""})});
  await assert.rejects(bad.action("/start",{id:randomUUID(),files:[]}),/Rootless/);
});
test("publisher only writes to a private dedicated repo and creates draft PR",async()=>{
  const dir=mkdtempSync(join(tmpdir(),"coding-pub-"));const keyFile=join(dir,"key");
  try{
    const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});writeFileSync(keyFile,privateKey.export({type:"pkcs8",format:"pem"}));
    const id=randomUUID(),calls=[],replies=[{token:"installation"},{private:true,full_name:"owner/mikan-coding-sandbox",default_branch:"main"},{object:{sha:"a"}},{tree:{sha:"b"}},{sha:"c"},{sha:"d"},{},{html_url:"https://github.com/owner/mikan-coding-sandbox/pull/1"}];
    const opts={repository:"owner/mikan-coding-sandbox",appId:"1",installationId:"2",keyFile,fetchImpl:async(url,opts)=>{calls.push({url,method:opts.method,body:opts.body&&JSON.parse(opts.body)});return {ok:true,json:async()=>replies.shift()};}};
    assert.throws(()=>codingPublisher({...opts,repository:"owner/game"}));
    const result=await codingPublisher(opts).publish({id,files});assert.match(result.url,/pull\/1$/);
    assert.equal(calls.at(-1).body.draft,true);assert.equal(calls[4].body.tree[0].path,"experiments/"+id+"/"+files[0].path);
    assert.deepEqual(calls[0].body.repositories,["mikan-coding-sandbox"]);
    assert.ok(calls.slice(1).every(c=>c.url.startsWith("https://api.github.com/repos/owner/mikan-coding-sandbox")));
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test("adjustable budgets are bounded; workspace lease uses requested time",()=>{
  assert.equal(CODING_LIMITS.steps,48);
  assert.deepEqual(codingBudget({steps:80,wallMs:25*60000}),{steps:80,wallMs:1500000});
  for(const bad of [{steps:0},{steps:121},{steps:1.1},{steps:"48"},{wallMs:0},{wallMs:31*60000}])assert.throws(()=>codingBudget(bad));
  assert.ok(containerArgs("sandbox","sha256:"+"a".repeat(64),25*60000).includes("--timeout=1680"));
});
test("budget exhaustion saves source before cleanup and resumes it",async()=>{
  const db=new DatabaseSync(":memory:");let source=[],n=0;const operations=[];
  const lab=createCodingSandbox({db,worker:async(p,b)=>{
    operations.push([p,b]);
    if(p==="/health")return {protocol:2};
    if(p==="/start")source=b.files;
    if(p==="/run"){source=files;return {exitCode:0,stdout:"ok",stderr:""};}
    if(p==="/snapshot")return {files:source,omitted:0,limited:false};
    return {};
  },requestModel:async()=>{n++;return call("run_command",{command:"write source"});}});
  const {id}=lab.start({task:"example",steps:2,wallMs:120000},config);
  await done(lab);const job=lab.get(id);
  assert.equal(n,2);assert.equal(job.state,"budget");assert.equal(job.steps,2);assert.equal(job.stepLimit,2);
  assert.equal(job.wallMs,120000);assert.deepEqual(job.files,files);assert.equal(job.digest,artifactDigest(files));
  assert.match(job.summary,/Saved source is available/);
  assert.deepEqual(operations.slice(-2).map(o=>o[0]),["/snapshot","/stop"]);
  lab.start({task:"continue",resumeId:id,steps:1,wallMs:120000},config);await done(lab);
  assert.deepEqual(operations.filter(o=>o[0]==="/start")[1][1].files,files);db.close();
});
test("failed final snapshot retains prior automatic checkpoint",async()=>{
  const db=new DatabaseSync(":memory:");let snapshots=0;
  const lab=createCodingSandbox({db,worker:async(p)=>p==="/health"?{protocol:2}:p==="/run"?{exitCode:0,stdout:"ok",stderr:""}:p==="/snapshot"?(++snapshots===1?{files,omitted:0,limited:false}:Promise.reject(Error("disconnected"))):{},requestModel:async()=>call("run_command",{command:"write source"})});
  const {id}=lab.start({task:"example",steps:1},config);await done(lab);
  const job=lab.get(id);assert.deepEqual(job.files,files);assert.match(job.snapshotNotice,/previous checkpoint retained/);db.close();
});
test("automatic Python source collection skips symlinks, binaries, hidden and generated paths",()=>{
  const dir=mkdtempSync(join(tmpdir(),"coding-auto-"));
  try{
    mkdirSync(join(dir,"src"));mkdirSync(join(dir,"target"));mkdirSync(join(dir,".git"));
    writeFileSync(join(dir,"src","main.blood"),"fn main() {}");
    writeFileSync(join(dir,"README.md"),"hello");
    writeFileSync(join(dir,"target","artifact.txt"),"generated");
    writeFileSync(join(dir,".git","config"),"not source");
    writeFileSync(join(dir,"binary"),Buffer.from([0,255]));
    symlinkSync("/etc/passwd",join(dir,"forbidden.txt"));
    symlinkSync("/etc",join(dir,"outside"));
    const p=spawnSync("python3",["-I","-c",autoSnapshotProgram.replace('"/workspace"',JSON.stringify(dir))],{encoding:"utf8"});
    assert.equal(p.status,0,p.stderr);
    const snapshot=JSON.parse(p.stdout);
    assert.deepEqual(snapshot.files.map(f=>f.path),["README.md","src/main.blood"]);
    assert.equal(snapshot.omitted,0);assert.equal(snapshot.limited,false);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test("outdated worker is rejected before opening a workspace",async()=>{
  const db=new DatabaseSync(":memory:");const calls=[];
  const lab=createCodingSandbox({db,worker:async p=>{calls.push(p);return {ready:true};},requestModel:async()=>{throw Error("must not call");}});
  const {id}=lab.start({task:"example"},config);await done(lab);
  assert.deepEqual(calls,["/health"]);assert.equal(lab.get(id).state,"failed");
  assert.match(lab.get(id).summary,/worker must be updated/);db.close();
});
test("time budget expires inference and retains an independent final snapshot",async t=>{
  t.mock.timers.enable({apis:["setTimeout"]});
  const db=new DatabaseSync(":memory:");let ready,stopped=false;const inflight=new Promise(r=>ready=r);
  const lab=createCodingSandbox({db,worker:async(p)=>p==="/health"?{protocol:2}:p==="/snapshot"?{files,omitted:0,limited:false}:p==="/stop"?(stopped=true,{}):{},requestModel:async({signal})=>{
    ready();return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));
  }});
  const {id}=lab.start({task:"timeout",steps:120,wallMs:60000},config);await inflight;
  t.mock.timers.tick(60000);
  for(let i=0;i<20&&lab.status().activeId;i++)await Promise.resolve();
  const job=lab.get(id);
  assert.equal(lab.status().activeId,null);assert.equal(job.state,"budget");assert.equal(job.budgetReason,"time");
  assert.deepEqual(job.files,files);assert.ok(stopped);db.close();
});

test("Coding Lab prompt leaves language specifics to existing project guidance",async()=>{
  const db=new DatabaseSync(":memory:");let request;
  const lab=createCodingSandbox({db,worker:async p=>p==="/health"?{protocol:2}:p==="/snapshot"?{files}: {},requestModel:async args=>{request=args;return call("finish",{paths:[files[0].path],summary:"done"});}});
  const {id}=lab.start({task:"Apply the requested correction using project instructions"},config);
  await done(lab);
  assert.equal(lab.get(id).state,"review");
  assert.doesNotMatch(request.system,/blood guide|blood map|blood show|Blood workshop/);
  assert.match(request.system,/project guidance and documentation when needed/);
  assert.match(request.system,/No network, secrets, personal memory, host access/);
  assert.match(request.system,/Publication requires separate owner approval/);
  assert.equal(request.history[0].content,"Apply the requested correction using project instructions");
  db.close();
});

test("named coding projects keep checkpoint lineage, source and fresh runs distinct",async()=>{
  const db=new DatabaseSync(":memory:");const seeds=[];let at=100;
  const opts={db,now:()=>++at,worker:async(p,b)=>{
    if(p==="/start")seeds.push(b.files);
    return p==="/health"?{protocol:2}:p==="/snapshot"?{files}:{};
  },requestModel:async()=>call("finish",{paths:[files[0].path],summary:"done"})};
  let lab=createCodingSandbox(opts);
  assert.throws(()=>lab.start({task:"test",projectName:"   "},config),/project name/);
  const first=lab.start({task:"Write example",projectName:"Fibonacci"},config).id;
  assert.throws(()=>lab.move(first,{projectName:"Other"}),/active/);
  await done(lab);
  const root=lab.get(first);
  const child=lab.start({task:"Fix assertions",resumeId:first,projectName:"Ignored"},config).id;
  await done(lab);
  assert.equal(lab.get(child).projectId,root.projectId);
  assert.equal(lab.get(child).projectName,"Fibonacci");
  assert.equal(lab.get(child).resumeId,first);
  assert.deepEqual(seeds[1],root.files);
  const fresh=lab.start({task:"Try from scratch",projectId:root.projectId},config).id;
  await done(lab);
  assert.equal(lab.get(fresh).projectId,root.projectId);
  assert.equal(lab.get(fresh).resumeId,undefined);
  assert.deepEqual(seeds[2],[]);
  const other=lab.start({task:"Write example",projectName:"Another project"},config).id;
  await done(lab);
  assert.notEqual(lab.get(other).projectId,root.projectId);
  assert.throws(()=>lab.start({task:"wrong",projectId:lab.get(other).projectId,resumeId:first},config),/different project/);
  assert.throws(()=>lab.start({task:"unknown",projectId:"missing"},config),/Project not found/);
  lab.remove(first);
  lab=createCodingSandbox(opts);
  assert.equal(lab.get(child).projectId,root.projectId);
  assert.equal(lab.get(child).projectName,"Fibonacci");
  const {id}=lab.start({task:"Continue after deleting root",resumeId:child},config);
  await done(lab);
  assert.equal(lab.get(id).projectId,root.projectId);
  assert.deepEqual(seeds.at(-1),files);
  db.close();
});

test("legacy checkpoint grouping is stable and moving a checkpoint preserves its exact artifact",()=>{
  const db=new DatabaseSync(":memory:");
  const opts={db,worker:null,requestModel:()=>{}};
  let lab=createCodingSandbox(opts);
  const insert=(task,at)=>{
    const id=randomUUID();
    db.prepare("INSERT INTO nas_coding_job VALUES(?,?,?)").run(id,at,JSON.stringify({id,task,state:"review",publishState:"none",files,digest:artifactDigest(files),events:[{at,kind:"finish",text:"done"}],createdAt:at,updatedAt:at}));
    return id;
  };
  const a=insert("Build a calculator",1),b=insert("Build a calculator",2),c=insert("Fix tests",3);
  assert.equal(lab.get(a).projectId,lab.get(b).projectId);
  assert.notEqual(lab.get(a).projectId,lab.get(c).projectId);
  const before=lab.get(c);
  const moved=lab.move(c,{projectId:lab.get(a).projectId});
  assert.equal(moved.projectId,lab.get(a).projectId);
  assert.deepEqual(lab.get(c),{...before,projectId:moved.projectId,projectName:moved.projectName});
  assert.throws(()=>lab.move(c,{projectId:"missing"}),/Project not found/);
  const named=lab.move(b,{projectName:"Calculator"});
  lab.move(a,{projectId:named.projectId});
  lab.move(c,{projectId:named.projectId});
  lab=createCodingSandbox(opts);
  assert.equal(lab.status().jobs.length,3);
  for(const id of [a,b,c]){
    const j=lab.get(id);
    assert.equal(j.projectId,named.projectId);
    assert.equal(j.projectName,"Calculator");
    assert.equal(j.digest,artifactDigest(files));
    assert.deepEqual(j.files,files);
  }
  db.close();
});
