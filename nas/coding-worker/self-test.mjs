// Run locally before enabling the network route. Requires a built image and real rootless Podman.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createWorker} from "./worker.mjs";
const worker=createWorker({key:randomUUID()+randomUUID(),image:process.env.MIKAN_CODING_IMAGE});
const id=randomUUID();
try{
  assert.equal((await worker.action("/health",{})).protocol,2);
  await worker.action("/start",{id,files:[],wallMs:120000});
  for(const command of [
    'test "$(id -u)" = 65534 && test -w /workspace && test -w /tmp && test ! -w /etc && test ! -e /run/podman/podman.sock && test ! -e /var/run/docker.sock && test ! -e /dev/kfd',
    'python3 -c "import socket; assert all(name == \'lo\' for _,name in socket.if_nameindex())"',
    'blood --version && blood guide list',
    'git init && blood new scratch && cd scratch && blood check && blood test && blood lint && blood build',
    'printf hello > proof.txt && ln -s /etc/passwd forbidden.txt'
  ]){
    const result=await worker.action("/run",{id,command});
    console.log(command,result.stdout,result.stderr);assert.equal(result.exitCode,0);
  }
  assert.deepEqual((await worker.action("/snapshot",{id,paths:["proof.txt"]})).files,[{path:"proof.txt",content:"hello"}]);
  await assert.rejects(worker.action("/snapshot",{id,paths:["forbidden.txt"]}));
  const auto=await worker.action("/snapshot",{id});
  assert.ok(auto.files.some(f=>f.path==="proof.txt"&&f.content==="hello"));
  assert.ok(!auto.files.some(f=>f.path==="forbidden.txt"));
  assert.equal((await worker.action("/run",{id,command:"false | head -1"})).exitCode,1);
  console.log("Real isolation, Blood tooling and source snapshot checks passed.");
}finally{await worker.shutdown();}
