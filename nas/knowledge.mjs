import {readFileSync,writeFileSync,renameSync,unlinkSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {joinNotionChunks,buildNotionChapterEvidence,readNotionChapter,notionManuscriptCharacterCount,notionReadingProfile,shouldRefetchNotionDocument,notionSceneLinksNeedRefresh,describeNotionSceneLinks} from "../src/notion-reading.ts";
import {webURL} from "./research.mjs";
const invalid=(message,status=400,code)=>Object.assign(Error(message),{status,...(code?{code}:{})});
const readFailures={
  "knowledge-scenes-missing":"Linked scene manuscripts are missing or outside enabled projects. Sync the relevant source or choose an available scene. Do not claim a complete chapter read.",
  "knowledge-prose-missing":"This page or linked scene has no approved manuscript prose. Locate the manuscript version; planning notes are not the story.",
  "knowledge-reading-budget":"The document exceeds the direct reading budget. Use ordered reading with a continuation cursor, or inspect the outline and read selected sections. Do not substitute random excerpts for a complete read.",
  "knowledge-manuscript-incomplete":"Some document sections are not explicitly approved. Inspect the outline or read the ordered source; distinguish version labels and do not claim a complete approved manuscript.",
  "knowledge-section-range":"Invalid section range or stale continuation. Inspect the current outline and restart the ordered read.",
  "knowledge-manuscript-scope":"This chapter has linked scenes. Use manuscript scope to read the complete chapter.",
  "knowledge-not-cached":"The requested page is not cached or is outside enabled projects. Find another available document.",
  "knowledge-disabled":"Reading this source is disabled.",
  "knowledge-empty":"No readable cached text on this page. Find another available document."
};
export function knowledgeReadFailure(e){
  const code=Object.hasOwn(readFailures,e?.code)?e.code:"knowledge-read-failed";
  return {code,message:readFailures[code]??"The cached document could not be read. Use another available document or acknowledge the limitation."};
}
const MAX_DISCOVERY=10000,MAX_PAGES=1000,MAX_BLOCKS=30000,MAX_CHARS=16000000;
const idOk=id=>typeof id==="string"&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(id);
const canonical=id=>id.replaceAll("-","").toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,"$1-$2-$3-$4-$5");
const rt=items=>Array.isArray(items)?items.map(x=>x.plain_text??x.text?.content??"").join(""):"";
const notionUrl=id=>"https://www.notion.so/"+id.replaceAll("-","");
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function meta(value){
  if(!idOk(value?.id)||!["page","database","data_source"].includes(value.object))return null;
  const id=canonical(value.id),title=value.object==="page"?rt(Object.values(value.properties??{}).find(p=>p.type==="title")?.title):rt(value.title);
  const parents=[value.parent?.[value.parent?.type],value.database_parent?.[value.database_parent?.type]].filter(idOk).map(canonical);
  return {id,title:title||"Untitled Notion "+value.object,url:notionUrl(id),kind:value.object,lastEdited:value.last_edited_time??"",parents:[...new Set(parents)]};
}
// Only read operations use this client, including POST search and data-source queries.
const RETRYABLE_NOTION_HTTP=new Set([429,500,502,503,504,529]);
const MAX_NOTION_RETRIES=4,MAX_RETRY_WAIT_MS=120000;
async function notionErrorCode(response){
  // Inspect only bounded error metadata; never expose the upstream message or body.
  const reader=response.body?.getReader();if(!reader)return {};
  const parts=[];let size=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384)return {};parts.push(Buffer.from(value));}
    const data=JSON.parse(Buffer.concat(parts).toString("utf8"));
    const codes=new Set(["validation_error","invalid_request","unauthorized","restricted_resource","object_not_found","rate_limited","service_overload","internal_server_error","service_unavailable"]);
    return {code:codes.has(data?.code)?data.code:null,blocked:data?.additional_data?.rate_limit_reason==="public_api_request_blocked"};
  }catch{return {};}
  finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
function notionOperation(path){
  if(path.startsWith("search"))return "page discovery";
  if(path.startsWith("blocks/"))return "block children";
  if(path.startsWith("data_sources/"))return "data source query";
  if(path.startsWith("databases/"))return "database metadata";
  if(path.startsWith("pages/"))return path.includes("/properties/")?"page property":"page metadata";
  return "connection check";
}
export function notionApi(token,{fetchImpl=fetch,wait=sleep,jitter=()=>Math.random()*250,onRetry=()=>{}}={}){
  let next=0;
  async function request(path,body){
    const operation=notionOperation(path);
    const opts={method:body?"POST":"GET",redirect:"error",headers:{Authorization:"Bearer "+token,"Notion-Version":"2025-09-03","Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})};
    // Never retry a future mutation merely because it uses the same client.
    const readOnly=!body||path==="search"||/^data_sources\/[^/]+\/query$/.test(path);
    for(let attempt=0;;attempt++){
      const delay=Math.max(0,next-Date.now());if(delay)await wait(delay);next=Date.now()+350;
      let failure,retryable=false,retryAfter=0;
      try{
        const response=await fetchImpl("https://api.notion.com/v1/"+path,{...opts,signal:AbortSignal.timeout(30000)});
        if(!response.ok){
          const code=response.status;
          const header=response.headers.get("retry-after");
          if(header!==null&&/^\d+$/.test(header))retryAfter=Number(header)*1000;
          const detail=await notionErrorCode(response);
          failure=invalid("Notion "+operation+" failed (HTTP "+code+")"+(detail.code?" · "+detail.code:"")+(detail.blocked?" · API access restricted; contact Notion support":""),code===429?429:502);
          retryable=RETRYABLE_NOTION_HTTP.has(code)&&!detail.blocked;
        }else{
          const reader=response.body?.getReader();if(!reader)throw invalid("Empty Notion "+operation+" response",502);
          let size=0;const parts=[];
          try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>5000000)throw invalid("Notion "+operation+" response exceeds safe size",502);parts.push(Buffer.from(value));}}
          finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
          try{const data=JSON.parse(Buffer.concat(parts).toString("utf8"));if(attempt)onRetry(null);return data;}
          catch{throw invalid("Invalid JSON in Notion "+operation+" response",502);}
        }
      }catch(e){
        if(e?.status)throw e;
        // Fetch and response-stream failures may contain URLs or private details.
        failure=invalid("Notion "+operation+" "+(e?.name==="TimeoutError"||e?.name==="AbortError"?"timed out":"network request failed"),502);
        retryable=true;
      }
      if(!readOnly||!retryable||attempt>=MAX_NOTION_RETRIES){
        if(attempt&&retryable)failure.message+=" after "+(attempt+1)+" attempts";
        throw failure;
      }
      if(retryAfter>MAX_RETRY_WAIT_MS)throw invalid(failure.message+"; Notion requested a long retry delay. Try again after "+Math.ceil(retryAfter/1000)+" seconds.",failure.status);
      const pause=Math.max(retryAfter,1000*2**attempt)+Math.floor(jitter());
      onRetry({operation,attempt:attempt+1,max:MAX_NOTION_RETRIES,waitSeconds:Math.ceil(pause/1000)});
      await wait(pause);
    }
  }
  async function list(path,body=null,max=MAX_BLOCKS){
    let cursor=null;const result=[],seen=new Set();
    do{
      const params=new URLSearchParams({page_size:"100",...(cursor?{start_cursor:cursor}:{})});
      const data=await request(body?path:path+"?"+params,body?{...body,page_size:100,...(cursor?{start_cursor:cursor}:{})}:undefined);
      if(!Array.isArray(data.results))throw invalid("Incomplete Notion pagination",502);
      result.push(...data.results);if(result.length>max)throw invalid("Notion "+notionOperation(path)+" exceeds safe limit of "+max+" results");
      if(!data.has_more)break;
      cursor=data.next_cursor;if(typeof cursor!=="string"||!cursor||seen.has(cursor))throw invalid("Incomplete Notion pagination",502);seen.add(cursor);
    }while(true);
    return result;
  }
  return {request,list};
}
export function notionChunks(text){
  const chars=Array.from(text),out=[];
  for(let i=0;i<chars.length;i+=1580){out.push(chars.slice(i,i+1800).join(""));if(i+1800>=chars.length)break;}
  return out;
}
// Structural navigation over the existing cache. Heading labels are source data,
// not inferred categories. A pre-heading section preserves all leading text.
export function documentSections(text){
  const matches=[...text.matchAll(/^(#{1,6})[ \t]+([^\n]+)$/gm)];
  const sections=[];
  if(!matches.length||matches[0].index>0)sections.push({title:"Opening text",level:0,start:0,end:matches[0]?.index??text.length});
  for(let i=0;i<matches.length;i++){
    const h=matches[i];sections.push({title:h[2].trim(),level:h[1].length,start:h.index,end:matches[i+1]?.index??text.length});
  }
  return sections.map((s,i)=>({section:i+1,...s,characters:Array.from(text.slice(s.start,s.end)).length}));
}
function orderedDocument(doc){
  const raw=joinNotionChunks(doc.chunks);
  // Related sources remain separate from the current page; links aren't a
  // license to read disabled projects or claim their contents were delivered.
  return {raw,sections:documentSections(raw),revision:createHash("sha256").update(raw).digest("hex").slice(0,24)};
}
function readOrdered(doc,scope,options,maxBytes){
  const {raw,sections,revision}=orderedDocument(doc);
  const outline=sections.map(({section,title,level,characters})=>({section,title:title.slice(0,180),level,characters}));
  if(scope==="outline")return {content:"Document outline only; no section body has been read.",coverage:"outline only",outline,revision,relatedPages:doc.relatedPages.map(s=>({id:s.id,title:s.title,url:s.url,kind:"notion"})),missingRelatedPages:doc.missingRelatedPages,childPages:doc.childPages??[],childLinksKnown:doc.childLinksKnown??false,unavailableChildPages:doc.unavailableChildPages??0};
  const start=options.startSection??1,end=options.endSection??sections.length,offset=options.offset??0;
  if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||!Number.isSafeInteger(offset)||start<1||end<start||end>sections.length||offset<0||(options.revision!==undefined&&options.revision!==revision)||(offset>0&&options.revision!==revision))throw invalid("Invalid or stale section range",400,"knowledge-section-range");
  const chars=Array.from(raw.slice(sections[start-1].start,sections[end-1].end));
  if(offset>=chars.length)throw invalid("Invalid continuation offset",400,"knowledge-section-range");
  let next=offset,bytes=0;
  while(next<chars.length){const size=Buffer.byteLength(JSON.stringify(chars[next]))-2;if(bytes+size>Math.max(0,maxBytes-900))break;bytes+=size;next++;}
  if(next===offset)throw invalid("Not enough context to read a section",400,"knowledge-reading-budget");
  // Prefer a paragraph/line boundary without skipping or repeating characters.
  if(next<chars.length){
    const lower=offset+Math.floor((next-offset)*0.75);
    for(let i=next-1;i>=lower;i--)if(chars[i]==="\n"){next=i+1;break;}
  }
  const completeRange=offset===0&&next===chars.length;
  const completePage=completeRange&&start===1&&end===sections.length;
  return {content:chars.slice(offset,next).join(""),coverage:completePage?(doc.relatedPages.length||doc.missingRelatedPages?"complete cached page (linked pages not read)":"complete cached page"):completeRange?"complete selected section range":"ordered partial section range",revision,range:{startSection:start,endSection:end,sectionCount:sections.length,offset,endOffset:next,totalCharacters:chars.length,completeRange,completePage,hasMore:next<chars.length,...(next<chars.length?{nextOffset:next}:{})},missingRelatedPages:doc.missingRelatedPages,linkedPageCount:doc.relatedPages.length};
}
function blockText(block){
  const kind=block.type,v=block[kind]??{};
  if(kind==="table_row")return (v.cells??[]).map(rt).join(" | ");
  let text=rt(v.rich_text)||rt(v.caption);
  if(/^heading_[123]$/.test(kind)&&text)text="#".repeat(Number(kind.at(-1)))+" "+text;
  if(kind==="to_do")text=(v.checked?"[x] ":"[ ] ")+text;
  return text;
}
async function collect(api,roots,progress,memo=null){
  const queue=roots.map(root=>({...root,path:[]})),seen=new Set(),pages=[];let blocks=0,chars=0;
  function remember(id,entry){if(memo&&memo.size<MAX_PAGES&&(memo.characters??0)+(entry.chars??0)<=MAX_CHARS){memo.set(id,entry);memo.characters=(memo.characters??0)+(entry.chars??0);}}
  function checkBudget(){if(blocks>MAX_BLOCKS)throw invalid("Notion library exceeds "+MAX_BLOCKS+" blocks; select fewer pages");if(chars>MAX_CHARS)throw invalid("Knowledge library exceeds "+MAX_CHARS+" characters; select fewer pages");}
  while(queue.length){
    const root=queue.shift(),id=root.id;
    const enqueue=children=>queue.push(...children.map(c=>({...c,path:[...root.path,root.title].slice(-24)})));
    if(seen.has(id))continue;seen.add(id);if(seen.size>MAX_PAGES)throw invalid("Library exceeds "+MAX_PAGES+" objects; select fewer pages");
    progress(pages.length,root.title);
    const cached=memo?.get(id);
    if(cached){blocks+=cached.blocks??0;chars+=cached.chars??0;checkBudget();enqueue(cached.children);if(cached.page)pages.push({...cached.page,path:root.path});continue;}
    if(root.kind==="database"){
      const db=await api.request("databases/"+id);
      const children=(db.data_sources??[]).filter(src=>idOk(src.id)).map(src=>({id:canonical(src.id),kind:"data_source",title:src.name??root.title}));enqueue(children);remember(id,{children});
      continue;
    }
    if(root.kind==="data_source"){
      const children=(await api.list("data_sources/"+id+"/query",{},MAX_PAGES)).map(meta).filter(Boolean);enqueue(children);remember(id,{children});
      continue;
    }
    const current=await api.request("pages/"+id),page=meta(current);
    if(!page)throw invalid("Invalid page metadata",502);
    const properties=[],relations=[];
    for(const [name,p] of Object.entries(current.properties??{})){
      if(p.type==="relation"){
        let rows=p.relation??[];
        if(p.has_more){
          if(typeof p.id!=="string")throw invalid("Incomplete relation property",502);
          rows=(await api.list("pages/"+id+"/properties/"+encodeURIComponent(decodeURIComponent(p.id)))).map(x=>x.relation);
        }
        for(const row of rows)if(idOk(row?.id))relations.push({property:name,id:canonical(row.id)});
      }else if(p.type!=="title"){
        const value=p.type==="rich_text"?rt(p.rich_text):["status","select"].includes(p.type)?p[p.type]?.name:p.type==="date"?p.date?.start:["number","checkbox","url"].includes(p.type)?p[p.type]:null;
        if(value!==null&&value!==undefined&&String(value).trim())properties.push("Notion property "+name+": "+String(value).slice(0,12000));
      }
    }
    const text=[],children=[];const beforeBlocks=blocks;
    async function visit(parent,depth){
      if(depth>24)throw invalid("Notion nesting exceeds safe limit");
      for(const b of await api.list("blocks/"+parent+"/children")){
        if(++blocks>MAX_BLOCKS)throw invalid("Notion library exceeds "+MAX_BLOCKS+" blocks; select fewer pages");
        if(b.type==="child_page"||b.type==="child_database"){
          if(idOk(b.id))children.push({id:canonical(b.id),kind:b.type==="child_page"?"page":"database",title:b[b.type]?.title??"Untitled"});continue;
        }
        const line=blockText(b);if(line.trim())text.push(line);
        if(b.has_children&&idOk(b.id))await visit(canonical(b.id),depth+1);
      }
    }
    await visit(id,0);
    const content=[...properties,...text].join("\n\n");if(content.length>1000000)throw invalid("A Notion page exceeds safe text budget");chars+=content.length;
    if(chars>MAX_CHARS)throw invalid("Knowledge library exceeds "+MAX_CHARS+" characters; select fewer pages");
    const row={...page,chunks:notionChunks(content),relations,childIds:children.filter(c=>c.kind==="page").map(c=>c.id)};pages.push({...row,path:root.path});enqueue(children);remember(id,{page:row,children,blocks:blocks-beforeBlocks,chars:content.length});
  }
  return pages;
}
export function createKnowledge({db,file="",apiFactory=notionApi,now=Date.now,read}){
  db.exec("CREATE TABLE IF NOT EXISTS notion_pages(id TEXT PRIMARY KEY,title TEXT NOT NULL,url TEXT NOT NULL,last_edited TEXT NOT NULL,synced_at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS notion_chunks(id INTEGER PRIMARY KEY,page_id TEXT NOT NULL REFERENCES notion_pages(id) ON DELETE CASCADE,title TEXT NOT NULL,content TEXT NOT NULL); CREATE VIRTUAL TABLE IF NOT EXISTS notion_fts USING fts5(title,content,tokenize='unicode61 remove_diacritics 2'); CREATE TABLE IF NOT EXISTS notion_page_relations(page_id TEXT NOT NULL,property TEXT NOT NULL,target_id TEXT NOT NULL,position INTEGER NOT NULL,PRIMARY KEY(page_id,property,target_id)); CREATE TABLE IF NOT EXISTS nas_knowledge_config(key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS nas_web_cache(url TEXT PRIMARY KEY,resolved_url TEXT NOT NULL,title TEXT NOT NULL,content TEXT NOT NULL,fetched_at INTEGER NOT NULL); CREATE VIRTUAL TABLE IF NOT EXISTS nas_web_fts USING fts5(url UNINDEXED,title,content,tokenize='unicode61 remove_diacritics 2')");
  db.exec("CREATE TABLE IF NOT EXISTS notion_source_pages(source_id TEXT NOT NULL,page_id TEXT NOT NULL,PRIMARY KEY(source_id,page_id)); CREATE INDEX IF NOT EXISTS notion_source_page_lookup ON notion_source_pages(page_id,source_id)");
  db.exec("CREATE TABLE IF NOT EXISTS notion_source_paths(source_id TEXT NOT NULL,page_id TEXT NOT NULL,path TEXT NOT NULL,PRIMARY KEY(source_id,page_id))");
  db.exec("CREATE TABLE IF NOT EXISTS notion_page_navigation(page_id TEXT PRIMARY KEY,child_ids TEXT NOT NULL)");
  const get=(key,fallback)=>{const r=db.prepare("SELECT value FROM nas_knowledge_config WHERE key=?").get(key);return r?JSON.parse(r.value):fallback;};
  const set=(key,value)=>db.prepare("INSERT INTO nas_knowledge_config VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key,JSON.stringify(value));
  let token="",syncing=false,job={state:"idle",done:0,title:"",error:null},available=[];
  if(file){try{token=readFileSync(file,"utf8").trim();}catch(e){if(e.code!=="ENOENT")throw Error("Could not open Notion credential");}}
  const localEnabled=()=>!!token&&get("allowNotionLocal",false)===true;
  const enabled=()=>get("allowNotionCloud",false)===true;
  const webEnabled=()=>get("cacheWeb",true)===true;
  function pages(allowed=null){return db.prepare("SELECT p.id,p.title,p.url,p.synced_at AS syncedAt,p.last_edited AS lastEdited,COUNT(c.id) AS chunkCount,COALESCE(SUM(length(c.content)),0) AS characters FROM notion_pages p LEFT JOIN notion_chunks c ON c.page_id=p.id"+(allowed===null?"":" WHERE "+scopeSql("p.id"))+" GROUP BY p.id ORDER BY p.title COLLATE NOCASE LIMIT 10000").all(...(allowed===null?[]:[JSON.stringify(allowed)]));}
  function webPages(){return db.prepare("SELECT url AS id,resolved_url AS url,title,length(content) AS characters,fetched_at AS fetchedAt FROM nas_web_cache ORDER BY fetched_at DESC LIMIT 200").all();}
  const sources=()=>get("sources",null);
  const allowedSources=()=>sources()?.filter(s=>s.mode!=="disabled").map(s=>s.id)??null;
  const scopeSql=column=>column+" IN (SELECT page_id FROM notion_source_pages WHERE source_id IN (SELECT value FROM json_each(?)))";
  function visible(id){const allowed=allowedSources();return allowed===null||!!db.prepare("SELECT 1 FROM notion_source_pages WHERE page_id=? AND source_id IN (SELECT value FROM json_each(?)) LIMIT 1").get(id,JSON.stringify(allowed));}
  const visiblePages=()=>pages(allowedSources());
  function sourceStatus(){return sources()?.map(s=>({...s,...get("sourceResult:"+s.id,{}),cachedPages:db.prepare("SELECT COUNT(*) AS n FROM notion_source_pages m JOIN notion_pages p ON p.id=m.page_id WHERE m.source_id=?").get(s.id).n}))??null;}
  function pageContexts(rows,scoped=false){
    const configured=sources()??[],roots=new Map(configured.filter(s=>!scoped||s.mode!=="disabled").map(s=>[s.id,s.title]));
    const byPage=new Map();
    for(const m of db.prepare("SELECT m.source_id,m.page_id,p.path FROM notion_source_pages m LEFT JOIN notion_source_paths p ON p.source_id=m.source_id AND p.page_id=m.page_id").all()){
      if(!roots.has(m.source_id))continue;
      const path=m.path?JSON.parse(m.path):[];
      const labels=path.length?path:[roots.get(m.source_id)];
      if(!byPage.has(m.page_id))byPage.set(m.page_id,[]);
      byPage.get(m.page_id).push(labels.join(" / "));
    }
    return rows.map(p=>({...p,projectPaths:[...new Set(byPage.get(p.id)??[])]}));
  }
  // Backfill ancestry for existing memberships from discovery metadata only.
  function adoptPaths(){
    const byId=new Map(available.map(p=>[p.id,p]));
    const save=db.prepare("INSERT OR IGNORE INTO notion_source_paths VALUES(?,?,?)");
    for(const m of db.prepare("SELECT source_id,page_id FROM notion_source_pages WHERE NOT EXISTS (SELECT 1 FROM notion_source_paths p WHERE p.source_id=notion_source_pages.source_id AND p.page_id=notion_source_pages.page_id)").all()){
      const root=sources()?.find(r=>r.id===m.source_id);if(!root)continue;
      const queue=[{id:m.page_id,path:[]}],seen=new Set();
      while(queue.length){
        const {id,path}=queue.shift();if(seen.has(id)||path.length>24)continue;seen.add(id);
        if(id===root.id){save.run(root.id,m.page_id,JSON.stringify(path));break;}
        for(const parent of byId.get(id)?.parents??[]){
          const title=parent===root.id?root.title:byId.get(parent)?.title;
          if(title)queue.push({id:parent,path:[title,...path]});
        }
      }
    }
  }
  function status(){return {sources:sourceStatus(),connected:!!token,allowNotionLocal:localEnabled(),allowNotionCloud:enabled(),cacheWeb:webEnabled(),allPages:get("allPages",false),selected:get("selected",[]),available,job:{...job},pages:pageContexts(pages()),webPages:webPages()};}
  function api(options){if(!token)throw invalid("Connect Notion first",409);return apiFactory(token,options);}
  function idle(){if(syncing)throw invalid("Notion sync is running",409);}
  async function listWith(client){const result=(await client.list("search",{},MAX_DISCOVERY)).map(meta).filter(Boolean);return [...new Map(result.map(r=>[r.id,r])).values()];}
  async function connect(secret){
    idle();if(typeof secret!=="string"||secret.length<20||secret.length>512||/\s/.test(secret))throw invalid("Enter a valid Notion integration secret");
    syncing=true;
    try{const client=apiFactory(secret);await client.request("users/me");const found=await listWith(client);
      if(file){const tmp=file+"."+randomUUID();try{writeFileSync(tmp,secret,{mode:0o600,flag:"wx"});renameSync(tmp,file);}catch{try{unlinkSync(tmp);}catch{}throw invalid("Could not save Notion credential",500);}}
      token=secret;available=found;set("allowNotionLocal",false);set("allowNotionCloud",false);set("selected",[]);set("allPages",false);return status();
    }finally{syncing=false;}
  }
  async function refresh(){idle();syncing=true;try{available=await listWith(api());tx(adoptPaths);return status();}finally{syncing=false;}}
  function settings(patch){
    idle();
    if(patch?.selected!==undefined&&(!Array.isArray(patch.selected)||patch.selected.length>MAX_PAGES||patch.selected.some(id=>!idOk(id))))throw invalid("Invalid page selection");
    if(patch?.sources!==undefined){
      if(!Array.isArray(patch.sources)||patch.sources.length>MAX_PAGES)throw invalid("Invalid project selection");
      const old=sources()??[],seen=new Set();
      const next=patch.sources.map(s=>{
        if(!idOk(s?.id)||!["active","paused","disabled"].includes(s.mode))throw invalid("Invalid project source");
        const id=canonical(s.id),root=old.find(r=>r.id===id)??available.find(r=>r.id===id);
        if(!root||seen.has(id))throw invalid("Select unique shared project roots from the page list");
        seen.add(id);return {id,title:root.title,kind:root.kind,mode:s.mode};
      });
      tx(()=>{
        for(const root of old)if(!seen.has(root.id)){db.prepare("DELETE FROM notion_source_paths WHERE source_id=?").run(root.id);db.prepare("DELETE FROM notion_source_pages WHERE source_id=?").run(root.id);db.prepare("DELETE FROM nas_knowledge_config WHERE key=?").run("sourceResult:"+root.id);}
        // Discovery metadata is enough to adopt existing cached descendants without fetching content.
        // Unknown ancestry stays unassigned rather than accidentally exposing another project.
        const attach=db.prepare("INSERT OR IGNORE INTO notion_source_pages SELECT ?,id FROM notion_pages WHERE id=?");
        for(const root of next.filter(r=>!old.some(o=>o.id===r.id))){
          const descendants=new Set([root.id]);let changed=true;
          while(changed){changed=false;for(const p of available)if(!descendants.has(p.id)&&p.parents.some(id=>descendants.has(id))){descendants.add(p.id);changed=true;}}
          for(const id of descendants)attach.run(root.id,id);
        }
        set("sources",next);adoptPaths();
      });
    }
    if(typeof patch?.allowNotionLocal==="boolean"&&token)set("allowNotionLocal",patch.allowNotionLocal);
    if(typeof patch?.allowNotionCloud==="boolean")set("allowNotionCloud",patch.allowNotionCloud);
    if(typeof patch?.cacheWeb==="boolean")set("cacheWeb",patch.cacheWeb);
    if(typeof patch?.allPages==="boolean")set("allPages",patch.allPages);
    if(patch?.selected!==undefined)set("selected",[...new Set(patch.selected.map(canonical))]);
    return status();
  }
  function tx(fn){db.exec("BEGIN IMMEDIATE");try{const value=fn();db.exec("COMMIT");return value;}catch(e){db.exec("ROLLBACK");throw e;}}
  function replacePages(rows,sourceId=null){
    tx(()=>{
      if(sourceId===null)db.exec("DELETE FROM notion_source_paths; DELETE FROM notion_source_pages; DELETE FROM notion_page_relations; DELETE FROM notion_page_navigation; DELETE FROM notion_fts; DELETE FROM notion_chunks; DELETE FROM notion_pages;");
      else {db.prepare("DELETE FROM notion_source_paths WHERE source_id=?").run(sourceId);db.prepare("DELETE FROM notion_source_pages WHERE source_id=?").run(sourceId);}
      const page=db.prepare("INSERT INTO notion_pages(id,title,url,last_edited,synced_at) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,url=excluded.url,last_edited=excluded.last_edited,synced_at=excluded.synced_at"),chunk=db.prepare("INSERT INTO notion_chunks(page_id,title,content) VALUES(?,?,?)"),fts=db.prepare("INSERT INTO notion_fts(rowid,title,content) VALUES(?,?,?)"),rel=db.prepare("INSERT OR IGNORE INTO notion_page_relations(page_id,property,target_id,position) VALUES(?,?,?,?)");
      for(const p of rows){
        if(sourceId!==null){
          db.prepare("DELETE FROM notion_fts WHERE rowid IN (SELECT id FROM notion_chunks WHERE page_id=?)").run(p.id);
          db.prepare("DELETE FROM notion_chunks WHERE page_id=?").run(p.id);
          db.prepare("DELETE FROM notion_page_relations WHERE page_id=?").run(p.id);
        }
        page.run(p.id,p.title,p.url,p.lastEdited,Math.floor(now()/1000));db.prepare("INSERT OR REPLACE INTO notion_page_navigation VALUES(?,?)").run(p.id,JSON.stringify(p.childIds??[]));for(const [i,r] of p.relations.entries())rel.run(p.id,r.property,r.id,i);for(const c of p.chunks){const row=chunk.run(p.id,p.title,c);fts.run(row.lastInsertRowid,p.title,c);}if(sourceId!==null){db.prepare("INSERT INTO notion_source_pages VALUES(?,?)").run(sourceId,p.id);db.prepare("INSERT INTO notion_source_paths VALUES(?,?,?)").run(sourceId,p.id,JSON.stringify(p.path));}}
    });
  }
  function sync(sourceId){
    const configured=sources();
    if(configured!==null){
      idle();const roots=configured.filter(s=>s.mode==="active"&&(sourceId===undefined||s.id===sourceId));
      if(!roots.length)throw invalid("Choose an active project to sync");
      const client=api({onRetry:retry=>{job={...job,retry};}});
      syncing=true;job={state:"running",done:0,title:"Starting project sync",error:null};
      void (async()=>{let done=0,failed=0;const unique=new Set();
        try{
          // Bounded per-run reuse avoids downloading overlapping roots twice.
          const memo=new Map();
          for(const root of roots){
            try{
              const rows=await collect(client,[root],(count,title)=>{job={state:"running",done:done+count,title,error:null,sourceId:root.id};},memo);
              replacePages(rows,root.id);
              rows.forEach(p=>unique.add(p.id));done+=rows.length;
              set("sourceResult:"+root.id,{lastSyncedAt:Math.floor(now()/1000),error:null});
            }catch(e){
              failed++;set("sourceResult:"+root.id,{...get("sourceResult:"+root.id,{}),error:e?.status?e.message:"Notion sync failed unexpectedly (internal error)"});
            }
          }
          job={state:failed?"failed":"finished",done:unique.size,title:"",error:failed?failed+" project(s) failed; see project status. Successful projects updated, failed projects kept their cache.":null};
        }catch{job={...job,state:"failed",retry:null,error:"Notion sync failed unexpectedly (internal error)"};}
        finally{syncing=false;}
      })();
      return status();
    }
    if(sourceId!==undefined)throw invalid("Enable project sync first");
    idle();const client=api({onRetry:retry=>{job={...job,retry};}}),all=get("allPages",false),selected=get("selected",[]);
    if(!all&&!selected.length)throw invalid("Choose shared pages or all shared pages before syncing");
    syncing=true;job={state:"running",done:0,title:"Discovering pages",error:null};
    void (async()=>{try{
      available=await listWith(client);const roots=available.filter(r=>all||selected.includes(r.id));
      const rows=await collect(client,roots,(done,title)=>{job={state:"running",done,title,error:null};});
      replacePages(rows);job={state:"finished",done:rows.length,title:"",error:null};
    }catch(e){job={...job,state:"failed",retry:null,error:e?.status?e.message:"Notion sync failed unexpectedly (internal error)"};}
    finally{syncing=false;}})();
    return status();
  }
  function disconnect(){idle();if(file)try{unlinkSync(file);}catch(e){if(e.code!=="ENOENT")throw invalid("Could not remove credential",500);}token="";available=[];set("allowNotionLocal",false);set("allowNotionCloud",false);set("allPages",false);set("selected",[]);set("sources",null);db.exec("DELETE FROM nas_knowledge_config WHERE key LIKE 'sourceResult:%'");replacePages([]);job={state:"idle",done:0,title:"",error:null};return status();}
  function document(id,scoped=false){
    if(!idOk(id))throw invalid("Invalid page ID");
    if(scoped&&!visible(id))throw invalid("Page is outside enabled Notion projects",404,"knowledge-not-cached");
    const p=db.prepare("SELECT id,title,url,synced_at AS syncedAt FROM notion_pages WHERE id=?").get(id);if(!p)throw invalid("Page is not cached",404,"knowledge-not-cached");
    const chunks=id=>db.prepare("SELECT content FROM notion_chunks WHERE page_id=? ORDER BY id").all(id).map(r=>r.content);
    const targets=db.prepare("SELECT target_id FROM notion_page_relations WHERE page_id=? AND property='Scenes' ORDER BY position").all(id);
    const relatedPages=[];let missingRelatedPages=0;
    for(const t of targets){const scene=db.prepare("SELECT id,title,url FROM notion_pages WHERE id=?").get(t.target_id);if(scene&&(!scoped||visible(t.target_id)))relatedPages.push({...scene,chunks:chunks(t.target_id)});else missingRelatedPages++;}
    const navigation=db.prepare("SELECT child_ids FROM notion_page_navigation WHERE page_id=?").get(id);
    const childIds=navigation?JSON.parse(navigation.child_ids):[];
    const childPages=childIds.flatMap(childId=>{
      if(scoped&&!visible(childId))return [];
      const child=db.prepare("SELECT id,title,url FROM notion_pages WHERE id=?").get(childId);
      return child?[{...child,kind:"notion"}]:[];
    });
    const doc={...p,chunks:chunks(id),relatedPages,missingRelatedPages,childPages,childLinksKnown:!!navigation,unavailableChildPages:childIds.length-childPages.length};
    if(doc.chunks.reduce((n,c)=>n+c.length,0)+relatedPages.reduce((n,s)=>n+s.chunks.reduce((x,c)=>x+c.length,0),0)>2000000)throw invalid("Document exceeds reading limit",400,"knowledge-reading-budget");
    return doc;
  }
  // Read-only targeted recovery: do not replace the library or silently claim
  // a new full sync. Use the same approved scene reader as the desktop.
  async function liveDocument(id){
    if(!token)throw invalid("Notion connection unavailable; sync linked scene pages",409);
    const client=api(),rows=await collect(client,[{id,kind:"page",title:"Requested chapter"}],()=>{});
    const chapter=rows.find(p=>p.id===id);
    if(!chapter)throw invalid("Chapter could not be opened");
    const relatedPages=[];let missingRelatedPages=0;
    for(const rel of chapter.relations.filter(r=>r.property==="Scenes")){
      const scene=rows.find(p=>p.id===rel.id)??(await collect(client,[{id:rel.id,kind:"page",title:"Linked scene"}],()=>{})).find(p=>p.id===rel.id);
      if(scene)relatedPages.push({title:scene.title,url:scene.url,chunks:scene.chunks});else missingRelatedPages++;
    }
    return {...chapter,relatedPages,missingRelatedPages,syncedAt:Math.floor(now()/1000),live:true};
  }
  const words=q=>[...new Set(String(q).normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[])].filter(t=>t.length>=2);
  const terms=q=>words(q).slice(0,24).map(t=>'"'+t+'"').join(" OR ");
  function candidates(question,history=[],previous=[],localOnly=false){
    const recent=history.filter(m=>m.role==="user").slice(-3).map(m=>m.content).join(" ");
    const query=terms(question+" "+recent);
    const out=[];
    if(localOnly?localEnabled():enabled()){
      const prior=previous.filter(s=>s.kind==="notion").map(s=>s.id);
      const allowed=allowedSources();
      const rows=query?db.prepare("SELECT c.page_id AS id FROM notion_fts JOIN notion_chunks c ON c.id=notion_fts.rowid WHERE notion_fts MATCH ?"+(allowed===null?"":" AND "+scopeSql("c.page_id"))+" ORDER BY bm25(notion_fts,5,1) LIMIT 500").all(query,...(allowed===null?[]:[JSON.stringify(allowed)])):[];
      // Rank unique documents before enforcing the result limit. A long page
      // can occupy many FTS chunk rows; project ancestry and title matches
      // must still surface the requested document, not just its hub.
      const queryWords=new Set(words(question)),historyWords=new Set(words(recent));
      const overlap=(tokens,set)=>tokens.filter(t=>set.has(t)).length;
      const ftsRank=new Map([...new Set(rows.map(r=>r.id))].map((id,i)=>[id,i]));
      const ranked=pageContexts(visiblePages(),true).map(p=>{
        const title=words(p.title),path=words(p.projectPaths.join(" "));
        const qt=overlap(title,queryWords),qp=overlap(path,queryWords);
        const ht=overlap(title,historyWords),hp=overlap(path,historyWords);
        return {p,score:qt*8+qp*6+ht*3+hp*2+(prior.includes(p.id)?1:0),fts:ftsRank.get(p.id)??Infinity};
      }).sort((a,b)=>b.score-a.score||a.fts-b.fts);
      for(const {p} of ranked.slice(0,120)){
        const linked=!!db.prepare("SELECT 1 FROM notion_page_relations WHERE page_id=? AND property='Scenes' LIMIT 1").get(p.id);
        out.push({id:p.id,title:p.title.slice(0,180),kind:"notion",url:p.url,syncedAt:p.syncedAt,cachedCharacters:p.characters,projectPaths:p.projectPaths.slice(0,3).map(path=>path.slice(0,300)),readScopes:linked?["outline","ordered","manuscript","scenes","excerpt"]:["outline","ordered","full","manuscript","excerpt"]});
      }
    }
    if(!localOnly&&webEnabled()&&query){
      const rows=db.prepare("SELECT url,title FROM nas_web_fts WHERE nas_web_fts MATCH ? ORDER BY bm25(nas_web_fts) LIMIT 12").all(query);
      for(const p of rows){const row=db.prepare("SELECT fetched_at AS fetchedAt,resolved_url AS url FROM nas_web_cache WHERE url=?").get(p.url);if(row&&now()-row.fetchedAt<86400000)out.push({id:p.url,title:p.title.slice(0,180),kind:"cached-web",...row});}
    }
    return out;
  }
  async function load(p,scope,question,provider,localOnly=false,options={}){
    if(p.kind==="notion"){
      if(localOnly?!localEnabled():!enabled())throw invalid("Notion retrieval is disabled",400,"knowledge-disabled");
      let doc=document(p.id,true);
      let text,coverage="excerpt",manuscriptEvidence;
      const configuredBudget=provider==="nvidia"?75000:localOnly?60000:24000;
      const maxBytes=Math.min(configuredBudget,Number.isSafeInteger(options.maxBytes)?Math.max(0,options.maxBytes):configuredBudget);
      if(scope==="outline"||scope==="ordered"){
        const result=readOrdered(doc,scope,options,maxBytes);
        if(Buffer.byteLength(JSON.stringify(result))>maxBytes&&scope==="outline")throw invalid("Outline exceeds available context",400,"knowledge-reading-budget");
        return {id:p.id,url:doc.url,title:doc.title,kind:"notion",syncedAt:doc.syncedAt,publishedDate:null,...result};
      }
      if(scope==="manuscript"){
        const profile=notionReadingProfile(provider,localOnly?(options.contextWindow??32768):16384);
        // NAS has no desktop Ollama sidecar. Never substitute hidden cloud
        // note-generation calls for the desktop's local summarizer.
        const readApproved=async()=>readNotionChapter(doc,async()=>{throw Error("No auxiliary summarization");},()=>{},()=>false,profile.contextWindow,"direct-only");
        try{text=await readApproved();}
        catch(e){if(localOnly||sources()!==null||!token||!shouldRefetchNotionDocument(e))throw e;doc=await liveDocument(p.id);text=await readApproved();}
        const evidence=buildNotionChapterEvidence(doc);manuscriptEvidence=evidence;
        coverage="complete approved manuscript ("+evidence.scenes.length+" scenes, "+notionManuscriptCharacterCount(evidence)+" characters)";
      }else if(scope==="scenes"){
        if(!localOnly&&sources()===null&&token&&notionSceneLinksNeedRefresh(doc))doc=await liveDocument(p.id);
        text=describeNotionSceneLinks(doc);coverage="linked scene metadata";
      }else if(scope==="full"){
        const original=joinNotionChunks(doc.chunks);if(doc.relatedPages.length||doc.missingRelatedPages)throw invalid("Select manuscript reading to include linked scenes",400,"knowledge-manuscript-scope");
        if(Buffer.byteLength(original)>maxBytes)throw invalid("Page exceeds direct reading budget; request a shorter section",400,"knowledge-reading-budget");
        text=original;coverage="complete cached page";
      }else{
        const query=terms(question);
        const hits=query?db.prepare("SELECT c.content FROM notion_fts JOIN notion_chunks c ON c.id=notion_fts.rowid WHERE notion_fts MATCH ? AND c.page_id=? ORDER BY bm25(notion_fts) LIMIT 6").all(query,p.id):[];
        text=(hits.length?hits.map(r=>r.content):doc.chunks.slice(0,2)).join("\n\n").slice(0,10000);
      }
      if(!text.trim())throw invalid("No readable cached text",400,"knowledge-empty");
      if(Buffer.byteLength(text)>maxBytes)throw invalid("Document exceeds remaining context",400,"knowledge-reading-budget");
      return {id:p.id,url:doc.url,title:doc.title,kind:"notion",content:text,syncedAt:doc.syncedAt,coverage,publishedDate:null,...(manuscriptEvidence?{manuscriptEvidence}:{}),...(doc.live?{live:true}:{})};
    }
    if(!webEnabled())throw invalid("Web cache disabled",400,"knowledge-disabled");
    const row=db.prepare("SELECT * FROM nas_web_cache WHERE url=?").get(p.id);
    if(!row)throw invalid("Cached webpage not found",400,"knowledge-not-cached");
    return {id:p.id,url:row.resolved_url,title:row.title,kind:"cached-web",content:row.content,fetchedAt:row.fetched_at,coverage:"cached page excerpt",publishedDate:null};
  }
  async function cachedRead(value,{fresh=false,recent=false}={}){
    const url=webURL(value);if(!url)throw invalid("Invalid public URL");
    const key=url.href,cacheable=!url.search,old=cacheable?db.prepare("SELECT * FROM nas_web_cache WHERE url=?").get(key):null,ttl=recent?3600000:86400000;
    if(webEnabled()&&!fresh&&old&&now()-old.fetched_at<ttl)return {url:old.resolved_url,title:old.title,content:old.content,kind:"page",publishedDate:null,fetchedAt:old.fetched_at,fromCache:true};
    const result=await read(key),fetchedAt=now();
    if(webEnabled()&&cacheable&&!new URL(result.url).search)tx(()=>{
      db.prepare("INSERT INTO nas_web_cache VALUES(?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET resolved_url=excluded.resolved_url,title=excluded.title,content=excluded.content,fetched_at=excluded.fetched_at").run(key,result.url,result.title,result.content.slice(0,10000),fetchedAt);
      db.prepare("DELETE FROM nas_web_fts WHERE url=?").run(key);db.prepare("INSERT INTO nas_web_fts(url,title,content) VALUES(?,?,?)").run(key,result.title,result.content.slice(0,10000));
      db.exec("DELETE FROM nas_web_cache WHERE url NOT IN (SELECT url FROM nas_web_cache ORDER BY fetched_at DESC LIMIT 200); DELETE FROM nas_web_fts WHERE url NOT IN (SELECT url FROM nas_web_cache);");
    });
    return {...result,fetchedAt,fromCache:false};
  }
  function remove(kind,id){
    idle();tx(()=>{if(kind==="notion"){
      db.prepare("DELETE FROM notion_source_paths WHERE page_id=?").run(id);db.prepare("DELETE FROM notion_source_pages WHERE page_id=?").run(id);db.prepare("DELETE FROM notion_fts WHERE rowid IN (SELECT id FROM notion_chunks WHERE page_id=?)").run(id);db.prepare("DELETE FROM notion_page_relations WHERE page_id=?").run(id);db.prepare("DELETE FROM notion_page_navigation WHERE page_id=?").run(id);db.prepare("DELETE FROM notion_chunks WHERE page_id=?").run(id);db.prepare("DELETE FROM notion_pages WHERE id=?").run(id);
    }else if(kind==="web"){db.prepare("DELETE FROM nas_web_fts WHERE url=?").run(id);db.prepare("DELETE FROM nas_web_cache WHERE url=?").run(id);}else throw invalid("Unknown knowledge kind");});return status();
  }
  function inspect(kind,id){if(kind==="notion"){const doc=document(id);return {title:doc.title,url:doc.url,content:joinNotionChunks(doc.chunks).slice(0,30000),relatedPages:doc.relatedPages.map(s=>({title:s.title,url:s.url})),missingRelatedPages:doc.missingRelatedPages};}if(kind==="web"){const row=db.prepare("SELECT title,resolved_url AS url,content FROM nas_web_cache WHERE url=?").get(id);if(row)return row;}throw invalid("Cached document not found",404);}
  // Expose only the synced writing cache to private local chat.
  function localWriting(){
    if(!localEnabled())return;
    return {
      candidates:(query,history=[],previous=[])=>candidates(query,history,previous,true),
      load:(page,scope,question,_provider,_localOnly,options={})=>{
        if(page.kind!=="notion")throw invalid("Expected a Notion page");
        return load(page,scope,question,"custom",true,options);
      }
    };
  }
  return {localWriting,status,connect,refresh,settings,sync,disconnect,candidates,notionPages:()=>enabled()?visiblePages().map(p=>({...p,kind:"notion"})):[],load,cachedRead,remove,inspect,isRunning:()=>syncing,enabled,webEnabled};
}
