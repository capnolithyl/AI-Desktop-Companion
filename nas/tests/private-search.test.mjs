import test from "node:test";
import assert from "node:assert/strict";
import {createPrivateSearchGate} from "../private-search.mjs";
import {openStore} from "../storage.mjs";
import {retryChatAttempt} from "../../src/web/nas-chat-attempt.ts";
function fixture(options={}){
  const requests=[],pending=[],controller=new AbortController();
  const gate=createPrivateSearchGate({search:async(...args)=>{requests.push(args);return [{title:"Public result"}];},validate:query=>({search:true,query:query.trim()}),secretCheck:value=>value.includes("SECRET"),onPending:v=>pending.push(v),signal:controller.signal,...options});
  return {gate,requests,pending,controller};
}
test("message offer indicator survives reload and inference diagnostics without marking ordinary messages",()=>{
  const store=openStore(":memory:");
  try{
    const {id}=store.newConversation();
    const offered=store.append(id,"user","public facts",null,"offer",{privateSearchOffered:true});
    const ordinary=store.append(id,"user","private chat",null,"ordinary");
    const reply=store.append(id,"assistant","reply",null,"reply",{privateSearchOffered:true});
    assert.equal(offered.privateSearchOffered,true);
    assert.equal(ordinary.privateSearchOffered,undefined);
    assert.equal(reply.privateSearchOffered,undefined);
    store.recordInference(offered.id,{outcome:"failed"});
    const messages=store.messages(id);
    assert.equal(messages[0].privateSearchOffered,true);
    assert.deepEqual(messages[0].inference,{outcome:"failed"});
    assert.equal(messages[1].privateSearchOffered,undefined);
    assert.equal(messages[2].privateSearchOffered,undefined);
  }finally{store.db.close();}
});
test("one exact displayed query, no network before matching approval or on replay",async()=>{
  const {gate,requests,pending}=fixture();
  const work=gate.request("  public hardware facts  ");
  const p=pending[0];
  assert.equal(p.query,"public hardware facts");
  assert.deepEqual(requests,[]);
  assert.equal(gate.decide({...p,digest:"wrong",approve:true}),false);
  assert.equal(gate.decide({...p,id:"wrong",approve:true}),false);
  assert.equal(gate.decide({...p,approve:"true"}),false);
  assert.equal(gate.decide({...p,query:"changed",approve:true}),true);
  assert.equal(gate.decide({...p,approve:true}),false);
  assert.equal((await work).status,"completed");
  assert.deepEqual(requests,[["public hardware facts",false]]);
  assert.equal((await gate.request("another")).status,"unavailable");
  gate.close();
});
test("deny, expiry, cancellation, disconnect and invalid payload fail closed",async()=>{
  for(const kind of ["deny","expire","abort","close","secret","control","invalid"]){
    let time=0;const {gate,requests,pending,controller}=fixture({now:()=>time,ttlMs:100,validate:q=>({search:q!=="invalid",query:q})});
    const work=gate.request(kind==="secret"?"SECRET":kind==="control"?"hello\nworld":kind==="invalid"?"invalid":"public facts");
    if(kind==="deny")assert.equal(gate.decide({...pending[0],approve:false}),true);
    if(kind==="expire"){time=100;assert.equal(gate.decide({...pending[0],approve:true}),false);}
    if(kind==="abort")controller.abort();
    if(kind==="close")gate.close();
    const r=await work;
    assert.equal(r.status,({deny:"denied",expire:"expired",abort:"cancelled",close:"cancelled",secret:"rejected",control:"rejected",invalid:"rejected"})[kind]);
    assert.deepEqual(requests,[]);
    assert.equal((await gate.request("retry")).status,"unavailable");
    gate.close();
  }
});
test("timeout without a browser response; transport failure is not retried",async()=>{
  const f=fixture({ttlMs:5});assert.equal((await f.gate.request("public")).status,"expired");assert.deepEqual(f.requests,[]);f.gate.close();
  const g=fixture({search:async()=>{throw Error("private upstream error");}});
  const work=g.gate.request("public");g.gate.decide({...g.pending[0],approve:true});
  assert.deepEqual(await work,{status:"failed"});g.gate.close();
});

test("reopened chat retry preserves the persisted offer but never replays an approval",async()=>{
  const store=openStore(":memory:");
  try{
    const {id}=store.newConversation();
    const message=store.append(id,"user","public facts",null,"offer",{privateSearchOffered:true});
    store.recordInference(message.id,{outcome:"failed"});
    const history=store.messages(id);
    const restored=retryChatAttempt(id,false,null,history.at(-1));
    assert.deepEqual(restored,{conversationId:id,messageId:message.id,text:"public facts",privateSearch:true});
    const original=fixture();
    const previous=original.gate.request("public facts");
    const oldApproval=original.pending[0];
    original.gate.decide({...oldApproval,approve:false});
    assert.equal((await previous).status,"denied");
    original.gate.close();
    const retry=fixture();
    const work=retry.gate.request("public facts");
    assert.notEqual(retry.pending[0].id,oldApproval.id);
    assert.equal(retry.gate.decide({...oldApproval,approve:true}),false);
    assert.deepEqual(retry.requests,[]);
    assert.equal(retry.gate.decide({...retry.pending[0],approve:true}),true);
    assert.equal((await work).status,"completed");
    assert.deepEqual(retry.requests,[["public facts",false]]);
    retry.gate.close();
    const ordinary=store.append(id,"user","ordinary",null,"ordinary");
    assert.equal(retryChatAttempt(id,false,null,ordinary).privateSearch,false);
    assert.equal(retryChatAttempt(id,false,null,{...ordinary,role:"assistant"}),null);
    assert.equal(retryChatAttempt(id,true,null,ordinary),null);
    assert.equal(retryChatAttempt(null,false,null,ordinary),null);
    assert.equal(retryChatAttempt(id,false,restored,history.at(-1)),restored);
    assert.equal(retryChatAttempt(id,false,{...restored,conversationId:"other"},ordinary).privateSearch,false);
  }finally{store.db.close();}
});
