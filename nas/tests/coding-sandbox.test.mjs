import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {randomUUID,generateKeyPairSync} from "node:crypto";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createCodingSandbox,codingWorkerClient} from "../coding-sandbox.mjs";
import {artifactFiles,artifactDigest} from "../coding-contract.mjs";
import {createWorker,containerArgs} from "../coding-worker/worker.mjs";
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
  const lab=createCodingSandbox({db,worker:async(p,b)=>{operations.push([p,b]);return p==="/run"?{exitCode:n===1?1:0,stdout:"test",stderr:""}:p==="/snapshot"?{files}:{};},publisher:{repository:"owner/mikan-coding-sandbox",publish:async()=>{pubs++;return {url:"https://github.com/owner/mikan-coding-sandbox/pull/1"};}},requestModel:async()=>{n++;return [call("run_command",{command:"false"}),call("run_command",{command:"true"}),call("checkpoint",{paths:[files[0].path],summary:"checkpoint"}),call("finish",{paths:[files[0].path],summary:"tested"})][Math.min(n-1,3)];}});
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
  const lab=createCodingSandbox({db,worker:async(p)=>{if(p==="/stop")stops++;return {};},requestModel:async({signal})=>{started();return new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(signal.reason),{once:true}));}});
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
    assert.deepEqual(seen.at(-1),["exec","mikan-coding-"+id,"/bin/sh","-c","echo hi; touch /tmp/test"]);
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
