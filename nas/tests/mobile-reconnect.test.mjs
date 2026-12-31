import test from "node:test";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {makeServer} from "../server.mjs";
import {openStore} from "../storage.mjs";
import {chatRecoveryPhase} from "../../src/web/nas-chat-attempt.ts";

const attempt={conversationId:"chat",messageId:"u1",text:"hello",expectedLastMessageId:null};
const user={id:"u1",role:"user",content:"hello",createdAt:1};
const reply={id:"a1",role:"assistant",content:"hi",createdAt:2};
test("recovery distinguishes matching live reply, unrelated activity, saved reply, and a true retry",()=>{
  const active={busy:true,activeChat:{id:"run",conversationId:"chat",messageId:"u1",stopping:false}};
  assert.equal(chatRecoveryPhase(attempt,active,[]),"running");
  assert.equal(chatRecoveryPhase(attempt,active,[user]),"running");
  assert.equal(chatRecoveryPhase(attempt,active,[user,reply]),"complete");
  assert.equal(chatRecoveryPhase(attempt,{busy:true,activeChat:{...active.activeChat,conversationId:"other"}},[user]),"blocked");
  assert.equal(chatRecoveryPhase(attempt,{busy:true,activeChat:{id:"legacy",stopping:false}},[user]),"blocked");
  assert.equal(chatRecoveryPhase(attempt,{busy:false,activeChat:null},[user]),"retry");
  assert.equal(chatRecoveryPhase(attempt,{busy:false,activeChat:null},[]),"retry");
  assert.equal(chatRecoveryPhase(attempt,{busy:false},[{...user,id:"other"}]),"changed");
  assert.equal(chatRecoveryPhase(attempt,{busy:false},[user,{...user,id:"u2"}]),"changed");
  assert.equal(chatRecoveryPhase(attempt,active,[{...user,inference:{outcome:"failed"}}]),"running");
});

test("real NAS SSE disconnect leaves the exact original chat running and lets read-only recovery find its saved reply",async()=>{
  const store=openStore(":memory:"),key="0123456789abcdef0123456789abcdef";
  let calls=0,release,entered;
  const started=new Promise(resolve=>entered=resolve),finish=new Promise(resolve=>release=resolve);
  const server=makeServer({store,key,config:{provider:"nvidia",model:"test",key:"synthetic-key"},generate:async args=>{
    calls++;entered();await finish;assert.equal(args.signal.aborted,false);args.onDelta("Saved reply");return "Saved reply";
  }});
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const base="http://127.0.0.1:"+server.address().port+"/api/",headers={Authorization:"Bearer "+key,"Content-Type":"application/json"},c=store.newConversation();
  const a={...attempt,conversationId:c.id};
  const controller=new AbortController(),send=signal=>fetch(base+"chat",{method:"POST",headers,body:JSON.stringify({...a}),signal});
  const ops=async()=>await (await fetch(base+"operations",{headers})).json();
  const history=async()=> (await (await fetch(base+"conversations/"+c.id+"/messages",{headers})).json()).messages;
  try{
    const response=await send(controller.signal);await started;assert.equal(response.status,200);
    controller.abort(); // simulate OS closing the transport in the background
    const active=await ops();assert.equal(active.activeChat.conversationId,c.id);assert.equal(active.activeChat.messageId,a.messageId);
    assert.equal(chatRecoveryPhase(a,active,await history()),"running");
    assert.equal((await send()).status,409);assert.equal(calls,1);
    release();
    let saved;
    for(let i=0;i<50;i++){const state=await ops(),messages=await history();if(chatRecoveryPhase(a,state,messages)==="complete"){saved=messages;break;}await delay(20);}
    assert.ok(saved);assert.deepEqual(saved.map(m=>m.role),["user","assistant"]);assert.equal(saved[1].content,"Saved reply");
    assert.equal(calls,1);assert.equal((await ops()).activeChat,null);
    const recovered=await send();assert.match(await recovered.text(),/event: done/);assert.equal(calls,1);
  }finally{release();controller.abort();await new Promise(resolve=>server.close(resolve));store.db.close();}
});
