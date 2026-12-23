import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {createKnowledge,notionApi} from "../knowledge.mjs";

const response=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers});
const id=n=>n.toString(16).padStart(8,"0")+"-0000-0000-0000-000000000000";
const page=n=>({object:"page",id:id(n),properties:{Name:{type:"title",title:[{plain_text:"Sample "+n}]},Related:{type:"relation",relation:n===1?[{id:id(2)}]:[]}}});
const block=n=>({type:"paragraph",paragraph:{rich_text:[{plain_text:"Synthetic text "+n}]}});
const listing=(results,next_cursor=null)=>({results,next_cursor,has_more:next_cursor!==null});
const waitUntilDone=async lib=>{
  for(let i=0;i<500&&lib.isRunning();i++)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(lib.isRunning(),false,"sync should settle");
  return lib.status();
};

test("Notion retries rate limits, transient server failures and network errors with bounded backoff",async()=>{
  const waits=[],calls=[];
  const api=notionApi("synthetic-secret",{wait:async ms=>waits.push(ms),jitter:()=>0,fetchImpl:async(url,opts)=>{
    calls.push({url,body:opts.body});
    if(calls.length===1)return response({},429,{"retry-after":"3"});
    if(calls.length===2)return response({},529,{"retry-after":"4"});
    if(calls.length===3)throw new TypeError("private upstream details");
    if(calls.length===4)return response({},503);
    return response(listing([page(1)]));
  }});
  assert.deepEqual(await api.list("search",{}),[page(1)]);
  assert.equal(calls.length,5);
  assert.ok(calls.every(call=>call.url===calls[0].url&&call.body===calls[0].body));
  assert.deepEqual(waits.filter(ms=>ms>=1000),[3000,4000,4000,8000]);
});

test("Notion permanent errors, excessive Retry-After and exhausted retries report safe actionable failures",async()=>{
  for(const [status,headers,expected,match] of [
    [403,{},1,/page metadata failed \(HTTP 403\)/],
    [429,{"retry-after":"121"},1,/Try again after 121 seconds/],
    [503,{},5,/HTTP 503\) after 5 attempts/]
  ]){
    let calls=0;
    const api=notionApi("synthetic-secret",{wait:async()=>{},jitter:()=>0,fetchImpl:async()=>{calls++;return response({message:"private upstream details"},status,headers);}});
    await assert.rejects(api.request("pages/"+id(1)),e=>{assert.match(e.message,match);assert.doesNotMatch(e.message,/private upstream details|synthetic-secret|00000001/);return true;});
    assert.equal(calls,expected);
  }
});

test("Notion restricted connections are not retried",async()=>{
  let calls=0;
  const api=notionApi("synthetic-secret",{wait:async()=>{},fetchImpl:async()=>{calls++;return response({code:"rate_limited",additional_data:{rate_limit_reason:"public_api_request_blocked"},message:"private details"},429);}});
  await assert.rejects(api.request("pages/"+id(1)),/API access restricted/);
  assert.equal(calls,1);
});

test("Notion retries interrupted response streams without exposing raw upstream errors",async()=>{
  let calls=0;
  const api=notionApi("synthetic-secret",{wait:async()=>{},jitter:()=>0,fetchImpl:async()=>{
    calls++;
    if(calls===1)return new Response(new ReadableStream({start(controller){controller.error(new TypeError("private network details"));}}));
    return response(page(1));
  }});
  assert.deepEqual(await api.request("pages/"+id(1)),page(1));
  assert.equal(calls,2);
});

test("450-page paginated sync survives interruption after 400 pages and atomically preserves cache on permanent failure",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  let total=262,mode="normal",lateCalls=0,syncSearchOffsets=[];
  let lib;const retries=[];
  const fetchImpl=async(url,opts)=>{
    const path=new URL(url).pathname.slice(4);
    if(path==="users/me")return response({});
    if(path==="search"){
      const offset=Number(JSON.parse(opts.body).start_cursor??0);
      syncSearchOffsets.push(offset);
      return response(listing(Array.from({length:Math.min(100,total-offset)},(_,i)=>page(offset+i+1)),offset+100<total?String(offset+100):null));
    }
    const n=parseInt(path.split("/")[1].split("-")[0],16);
    if(path.startsWith("pages/"))return response(page(n));
    assert.ok(path.startsWith("blocks/"));
    if(n===401){
      lateCalls++;
      assert.equal(lib.status().job.done,400);
      assert.equal(lib.status().pages.length,mode==="permanent"?450:262);
      if(mode==="transient"&&lateCalls===1)return response({},429,{"retry-after":"1"});
      if(mode==="permanent")return response({},404);
    }
    return response(listing([block(n)]));
  };
  lib=createKnowledge({db,apiFactory:(token,options)=>notionApi(token,{fetchImpl,wait:async()=>{},jitter:()=>0,...options,onRetry:retry=>{options?.onRetry?.(retry);if(retry)retries.push(retry);}})});
  try{
    await lib.connect("synthetic-notion-secret");
    lib.settings({allPages:true,allowNotionLocal:true});
    lib.sync();assert.equal((await waitUntilDone(lib)).pages.length,262);
    total=450;mode="transient";syncSearchOffsets=[];
    lib.sync();const completed=await waitUntilDone(lib);
    assert.equal(completed.job.state,"finished");assert.equal(completed.job.done,450);
    assert.equal(completed.pages.length,450);assert.equal(lateCalls,2);
    assert.deepEqual(syncSearchOffsets,[0,100,200,300,400]);
    assert.ok(retries.some(r=>r.operation==="block children"&&r.attempt===1&&r.waitSeconds===1));
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notion_fts").get().n,450);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notion_page_relations").get().n,1);
    const snapshot=completed.pages;
    mode="permanent";lateCalls=0;total=451;
    lib.sync();const failed=await waitUntilDone(lib);
    assert.equal(failed.job.state,"failed");assert.equal(failed.job.done,400);
    assert.match(failed.job.error,/block children failed \(HTTP 404\)/);
    assert.equal(lateCalls,1);assert.deepEqual(failed.pages,snapshot);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notion_fts").get().n,450);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM notion_page_relations").get().n,1);
    assert.equal(lib.inspect("notion",id(450)).content,"Synthetic text 450");
  }finally{db.close();}
});
