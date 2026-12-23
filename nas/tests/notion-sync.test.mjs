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

test("project sync migrates existing cache, isolates failed roots, gates retrieval and reuses overlapping pages",async()=>{
  const db=new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  const parent=(n,p)=>({...page(n),parent:{type:"page_id",page_id:id(p)}});
  const catalog=[page(1),parent(2,1),page(3),parent(4,3),page(5)];
  catalog[0].properties.Scenes={type:"relation",relation:[{id:id(4)}]};
  let fail=false,removed=false,calls=[],revision=1;
  const client={request:async path=>{
    calls.push(path);if(path==="users/me")return {};
    return catalog.find(p=>p.id===path.split("/")[1]);
  },list:async path=>{
    calls.push(path);if(path==="search")return catalog;
    const n=parseInt(path.split("/")[1].split("-")[0],16);
    if(n===5&&fail)throw Object.assign(Error("Notion block children failed (HTTP 404)"),{status:502});
    const children=n===1&&!removed?[2]:n===3?[4]:[];
    return [{type:"paragraph",paragraph:{rich_text:[{plain_text:"Revision "+revision+" page "+n}]}},...children.map(c=>({id:id(c),type:"child_page",child_page:{title:"Sample "+c}}))];
  }};
  const lib=createKnowledge({db,apiFactory:()=>client});
  const source=(n,mode)=>({id:id(n),mode});
  try{
    await lib.connect("synthetic-notion-secret");
    lib.settings({allPages:true,allowNotionLocal:true,allowNotionCloud:true});
    lib.sync();assert.equal((await waitUntilDone(lib)).pages.length,5);
    lib.settings({sources:[source(1,"active"),source(3,"paused"),source(5,"active"),source(2,"active")]});
    assert.deepEqual(lib.status().sources.map(s=>s.cachedPages),[2,2,1,1]);
    assert.equal(lib.status().pages.length,5);
    revision=2;fail=true;calls=[];
    lib.sync();const result=await waitUntilDone(lib);
    assert.equal(result.job.state,"failed");
    assert.equal(result.sources[0].error,null);
    assert.match(result.sources[2].error,/404/);
    assert.equal(result.pages.length,5);
    assert.equal(calls.filter(p=>p==="blocks/"+id(2)+"/children").length,1);
    assert.ok(!calls.includes("search")&&!calls.includes("pages/"+id(3))&&!calls.includes("pages/"+id(4)));
    assert.equal(lib.inspect("notion",id(3)).content,"Revision 1 page 3");
    assert.equal(lib.inspect("notion",id(5)).content,"Revision 1 page 5");
    assert.equal(lib.inspect("notion",id(2)).content,"Revision 2 page 2");
    assert.equal(lib.notionPages().length,5);
    lib.settings({sources:[source(1,"active"),source(3,"disabled"),source(5,"disabled"),source(2,"paused")]});
    assert.deepEqual(lib.notionPages().map(p=>p.id),[id(1),id(2)]);
    assert.deepEqual(lib.localWriting().candidates("Revision").map(p=>p.id).sort(),[id(1),id(2)]);
    await assert.rejects(lib.load({id:id(4),kind:"notion"},"full","","nvidia"),/outside enabled/);
    await assert.rejects(lib.localWriting().load({id:id(4),kind:"notion"},"full",""),/outside enabled/);
    calls=[];
    await assert.rejects(lib.load({id:id(1),kind:"notion"},"scenes","","nvidia"),/Not all linked scene manuscripts/);
    assert.equal(calls.length,0,"cloud must not recover excluded scenes live");
    assert.throws(()=>lib.sync(id(3)),/active project/);
    removed=true;lib.sync(id(1));await waitUntilDone(lib);
    assert.equal(lib.status().sources[0].cachedPages,1);
    assert.ok(lib.notionPages().some(p=>p.id===id(2)),"overlapping paused membership survives");
    lib.settings({sources:[source(1,"active"),source(3,"disabled"),source(5,"disabled"),source(2,"disabled")]});
    assert.deepEqual(lib.notionPages().map(p=>p.id),[id(1)]);
    assert.equal(lib.status().pages.length,5,"removed or disabled pages remain cached");
    const restarted=createKnowledge({db,apiFactory:()=>client});
    assert.equal(restarted.status().sources[1].mode,"disabled");
    assert.equal(restarted.status().pages.length,5);
    assert.equal(restarted.status().sources[2].cachedPages,1);
  }finally{db.close();}
});

test("block guard applies separately to each project, not the whole workspace",async()=>{
  const db=new DatabaseSync(":memory:");
  const blocks=Array.from({length:16000},()=>({type:"paragraph",paragraph:{rich_text:[]}}));
  const client={request:async path=>path==="users/me"?{}:page(Number(path.split("/")[1].slice(7,8))),list:async path=>path==="search"?[page(1),page(2)]:blocks};
  const lib=createKnowledge({db,apiFactory:()=>client});
  try{
    await lib.connect("synthetic-notion-secret");
    lib.settings({allPages:true});
    lib.sync();const legacy=await waitUntilDone(lib);
    assert.match(legacy.job.error,/30000 blocks/);
    lib.settings({sources:[{id:id(1),mode:"active"},{id:id(2),mode:"active"}]});
    lib.sync();const directed=await waitUntilDone(lib);
    assert.equal(directed.job.state,"finished");
    assert.equal(directed.pages.length,2);
  }finally{db.close();}
});

test("project paths persist and distinguish duplicate titles without exposing disabled project ancestry",async()=>{
 const db=new DatabaseSync(":memory:");
 const root=page(1),other=page(2),child={...page(3),parent:{type:"page_id",page_id:id(1)}},child2={...page(4),parent:{type:"page_id",page_id:id(2)}};
 child.properties.Name.title=[{plain_text:"Chapter 1"}];child2.properties.Name.title=[{plain_text:"Chapter 1"}];
 child.properties.Scenes={type:"relation",relation:[{id:id(4)}]};
 const catalog=[root,other,child,child2];
 const client={request:async path=>path==="users/me"?{}:catalog.find(p=>p.id===path.split("/")[1]),list:async path=>{
  if(path==="search")return catalog;
  const n=Number(path.split("/")[1].slice(7,8));
  return [block(n),...([1,2].includes(n)?[{id:id(n+2),type:"child_page",child_page:{title:"Chapter 1"}}]:[])];
 }};
 const lib=createKnowledge({db,apiFactory:()=>client});
 try{
  await lib.connect("synthetic-notion-secret");
  lib.settings({sources:[{id:id(1),mode:"active"},{id:id(2),mode:"active"}],allowNotionLocal:true});
  lib.sync();await waitUntilDone(lib);
  const duplicates=lib.status().pages.filter(p=>p.title==="Chapter 1");
  assert.deepEqual(duplicates.map(p=>p.projectPaths),[["Sample 1"],["Sample 2"]]);
  assert.deepEqual(lib.localWriting().candidates("Chapter").find(p=>p.id===id(3)).readScopes,["outline","ordered","manuscript","scenes","excerpt"]);
  await assert.rejects(lib.localWriting().load({id:id(3),kind:"notion"},"full",""),{code:"knowledge-manuscript-scope"});
  lib.settings({sources:[{id:id(1),mode:"active"},{id:id(2),mode:"disabled"}]});
  assert.ok(!JSON.stringify(lib.localWriting().candidates("Chapter")).includes("Sample 2"));
  await assert.rejects(lib.localWriting().load({id:id(3),kind:"notion"},"manuscript",""),{code:"knowledge-scenes-missing"});
  assert.equal(lib.status().pages.length,4);
  const reopened=createKnowledge({db});
  assert.deepEqual(reopened.status().pages.filter(p=>p.title==="Chapter 1").map(p=>p.projectPaths),[["Sample 1"],["Sample 2"]]);
 }finally{db.close();}
});

test("directed local search ranks chapter title and project ancestry above unrelated body hits",async()=>{
 const db=new DatabaseSync(":memory:");
 const named=(n,title)=>({...page(n),properties:{Name:{type:"title",title:[{plain_text:title}]}}});
 const root=named(1,"Mountain Library"),other=named(2,"Other Project"),target=named(3,"Chapter One"),duplicate=named(4,"Chapter One");
 const noise=Array.from({length:45},(_,i)=>named(i+10,"Unrelated document "+i));
 const catalog=[root,other,target,duplicate,...noise];
 const child=p=>({id:p.id,type:"child_page",child_page:{title:p.properties.Name.title[0].plain_text}});
 const heading=t=>({type:"heading_2",heading_2:{rich_text:[{plain_text:t}]}});
 const paragraph=t=>({type:"paragraph",paragraph:{rich_text:[{plain_text:t}]}});
 const client={request:async path=>path==="users/me"?{}:catalog.find(p=>p.id===path.split("/")[1]),list:async path=>{
  if(path==="search")return catalog;
  const pid=path.split("/")[1];
  if(pid===root.id)return [child(target)];
  if(pid===other.id)return [child(duplicate),...noise.map(child)];
  if(pid===target.id)return [heading("Chapter summary · Continuity reference (not manuscript)"),paragraph("Planning only."),heading("Scene One · Approved"),paragraph("A synthetic scene."),heading("Scene Two · Approved"),paragraph("Another synthetic scene.")];
  return [paragraph("Mountain Library Chapter One ".repeat(30))];
 }};
 const lib=createKnowledge({db,apiFactory:()=>client});
 try{
  await lib.connect("synthetic-notion-secret");
  lib.settings({sources:[{id:root.id,mode:"active"},{id:other.id,mode:"active"}],allowNotionLocal:true});
  lib.sync();await waitUntilDone(lib);
  const writing=lib.localWriting();
  const matches=writing.candidates("Mountain Library Chapter One");
  assert.equal(matches[0].id,target.id);
  const broad=writing.candidates("Mountain Library",[{role:"user",content:"Read Chapter One"}]);
  assert.ok(broad.findIndex(p=>p.id===target.id)<broad.findIndex(p=>p.id===duplicate.id));
  assert.match(lib.inspect("notion",target.id).content,/## Scene One/);
  const result=await writing.load(matches[0],"manuscript","");
  assert.match(result.coverage,/2 scenes/);assert.match(result.content,/Another synthetic scene/);assert.doesNotMatch(result.content,/Planning only/);
  lib.settings({sources:[{id:root.id,mode:"active"},{id:other.id,mode:"disabled"}]});
  assert.equal(writing.candidates("Chapter One").some(p=>p.id===duplicate.id),false);
  assert.equal(lib.status().pages.length,catalog.length);
 }finally{db.close();}
});

test("generic navigation preserves source order, range coverage, Unicode and revision across bounded reads",async()=>{
 const db=new DatabaseSync(":memory:");
 const root=page(1),child=page(2);
 const heading=t=>({type:"heading_2",heading_2:{rich_text:[{plain_text:t}]}});
 const paragraph=t=>({type:"paragraph",paragraph:{rich_text:[{plain_text:t}]}});
 const client={request:async path=>path==="users/me"?{}:path.endsWith(root.id)?root:child,list:async path=>{
   if(path==="search")return [root,child];
   if(path.includes(root.id))return [heading("Reference"),paragraph("Planning material only."),heading("Scene One · Approved"),paragraph("Synthetic first section. ".repeat(100)),heading("Scene Two · Provisionally accepted"),paragraph("A 🐈 and a quoted \"sentence\". ".repeat(140)),heading("Scene Three · Approved"),paragraph("Synthetic last section."),{id:child.id,type:"child_page",child_page:{title:"Child"}}];
   return [paragraph("Child text.")];
 }};
 const lib=createKnowledge({db,apiFactory:()=>client});
 try{
   await lib.connect("synthetic-notion-secret");lib.settings({sources:[{id:root.id,mode:"active"}],allowNotionLocal:true});lib.sync();await waitUntilDone(lib);
   const writing=lib.localWriting(),p={kind:"notion",id:root.id};
   const outline=await writing.load(p,"outline","");
   assert.deepEqual(outline.outline.map(s=>s.title),["Reference","Scene One · Approved","Scene Two · Provisionally accepted","Scene Three · Approved"]);
   assert.equal(outline.childPages[0].id,child.id);assert.equal(outline.childLinksKnown,true);
   assert.doesNotMatch(JSON.stringify(outline),/Synthetic first section|Planning material only/);
   await assert.rejects(writing.load(p,"manuscript",""),{code:"knowledge-manuscript-incomplete"});
   const expected=lib.inspect("notion",root.id).content;
   let offset=0,reconstructed="",parts=0;
   do{
     const result=await writing.load(p,"ordered","",undefined,false,{offset,revision:outline.revision,maxBytes:2000});
     assert.equal(result.range.offset,offset);assert.ok(result.range.endOffset>offset);
     assert.equal(result.range.completePage,false);assert.equal(result.coverage,"ordered partial section range");
     reconstructed+=result.content;parts++;offset=result.range.nextOffset;
     if(parts>30)assert.fail("non-progressing continuation");
   }while(offset!==undefined);
   assert.equal(reconstructed,expected);assert.ok(parts>1);
   const range=await writing.load(p,"ordered","",undefined,false,{startSection:2,endSection:4,maxBytes:20000});
   assert.equal(range.coverage,"complete selected section range");assert.equal(range.range.completePage,false);
   assert.match(range.content,/Provisionally accepted/);assert.doesNotMatch(range.content,/Planning material/);
   await assert.rejects(writing.load(p,"ordered","",undefined,false,{offset:5,revision:"stale"}),{code:"knowledge-section-range"});
   await assert.rejects(writing.load(p,"ordered","",undefined,false,{startSection:0}),{code:"knowledge-section-range"});
   // Old cache: headings still readable, child metadata honestly unknown.
   db.exec("DELETE FROM notion_page_navigation");
   assert.equal((await writing.load(p,"outline","")).childLinksKnown,false);
   lib.settings({sources:[{id:root.id,mode:"disabled"}]});
   await assert.rejects(writing.load(p,"outline",""),{code:"knowledge-not-cached"});
   assert.equal(lib.status().pages.length,2);
 }finally{db.close();}
});
