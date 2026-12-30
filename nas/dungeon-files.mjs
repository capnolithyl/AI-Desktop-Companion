import {openSync,closeSync,fstatSync,readSync,constants,lstatSync,readdirSync,realpathSync} from "node:fs";
import {join,resolve} from "node:path";
import {containsCredential} from "./companion-agent.mjs";

// Mount only the approved Shared subtree and optional exact root notes.
const DEFAULT_ROOT="/dungeon-shared";
const ROOT_NOTES=Object.freeze({"Entrance.md":"/dungeon-entrance.md","The First Expedition.md":"/dungeon-expedition.md"});
const DEFAULT_BUDGET=256*1024,MAX_BUDGET=1024*1024,MAX_SCAN=16*1024*1024,MAX_FILES=2048,MAX_ENTRIES=8192,MAX_DEPTH=16,MAX_RELEVANT=8;
const badPart=name=>name.startsWith(".")||name.startsWith("@")||/^(?:private|review[ _-]*only)$/i.test(name)||name.includes("\\")||/[\x00-\x1f]/.test(name);
const failure=code=>Object.assign(Error("Approved Dungeon Markdown unavailable"),{code});
const error=()=>failure("dungeon-scan-limit");
const failureCode=e=>["EACCES","EPERM"].includes(e?.code)?"dungeon-permission-denied":e?.code==="ENOENT"?"dungeon-file-missing":e?.code==="ERR_ENCODING_INVALID_ENCODED_DATA"?"dungeon-invalid-utf8":["dungeon-scan-limit","dungeon-invalid-root","dungeon-file-too-large","dungeon-file-changed","dungeon-not-regular"].includes(e?.code)?e.code:"dungeon-files-unavailable";
const words=s=>String(s).normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)??[];
const stop=new Set("what which who how when where why can could would should please tell about me my your you the and for from with this that are was were have has does did know remember dungeon note notes vault files markdown information give read show search find next improve tackle work project projects current status update changes things thing interesting really need needs want going happen happens tomorrow today now best better plan plans advice help our we us it its is in on of to as at or be not if so an by".split(" "));
const terms=s=>[...new Set(words(s).filter(w=>!stop.has(w)))].slice(0,32);
const normalized=s=>words(s).join(" ");
const phraseIn=(text,phrase)=>!!phrase&&(" "+text+" ").includes(" "+phrase+" ");
const stem=path=>path.split("/").at(-1).replace(/\.md$/i,"");
function noteSignals(note){
  const title=normalized(stem(note.path));
  const heading=note.content.replace(/^\uFEFF/,"").match(/^#\s+(.+)$/m)?.[1]??"";
  const front=note.content.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n");
  const header=front.startsWith("---\n")?front.split("\n---",2)[0]:"";
  const meta=header.match(/^(?:aliases|tags|title):[^\n]*(?:\n[ \t]+-[^\n]*)*/gim)?.join(" ")??"";
  const titleTerms=new Set(words(title+" "+heading+" "+meta));
  const bodyTerms=new Map();
  for(const w of words(note.content))bodyTerms.set(w,Math.min(5,(bodyTerms.get(w)??0)+1));
  const links=[...note.content.matchAll(/\[\[([^\]\n]+)\]\]/g)].map(m=>normalized(m[1].split("|")[0].split("#")[0].replace(/\.md$/i,""))).filter(Boolean);
  return {note,title,titleTerms,bodyTerms,links};
}
// Rank complete eligible files, favor specific title and rare-term matches.
// Expand one hop from at most two strong anchors; never follow arbitrary paths.
function rankNotes(notes,query){
  const q=terms(query),queryText=normalized(query);
  if(!q.length||!notes.length)return {ranked:[],matched:0};
  const signals=notes.map(noteSignals),df=new Map();
  for(const w of q)df.set(w,signals.filter(s=>s.titleTerms.has(w)||s.bodyTerms.has(w)).length);
  const weight=w=>Math.log(1+(signals.length+1)/(1+(df.get(w)??0)));
  const scored=signals.map(s=>{
    const titleScore=q.reduce((sum,w)=>sum+(s.titleTerms.has(w)?9*weight(w):0),0);
    const bodyScore=q.reduce((sum,w)=>sum+(s.bodyTerms.has(w)?weight(w)*(1+Math.log(s.bodyTerms.get(w))*.25):0),0);
    const exact=phraseIn(queryText,s.title);
    const exactScore=exact?12+q.filter(w=>s.titleTerms.has(w)).reduce((sum,w)=>sum+3*weight(w),0):0;
    return {...s,titleScore,exact,score:titleScore+bodyScore+exactScore};
  });
  scored.sort((a,b)=>b.score-a.score||a.note.path.localeCompare(b.note.path));
  const anchors=scored.filter(s=>s.exact||s.titleScore>=6&&s.titleScore>=scored[0].titleScore*.65).slice(0,2);
  const peak=scored[0].score;
  const aliases=new Map();
  for(const s of scored)for(const k of new Set([s.title,normalized(s.note.path.replace(/\.md$/i,"")),normalized(s.note.path.replace(/^Shared\//,"").replace(/\.md$/i,""))])){
    if(!aliases.has(k))aliases.set(k,[]);
    aliases.get(k).push(s);
  }
  for(const anchor of anchors)for(const link of new Set(anchor.links)){
    const matches=aliases.get(link);
    if(matches?.length!==1||matches[0]===anchor)continue;
    const s=matches[0];
    if(s.score>0||anchor.exact)s.linkBonus=Math.max(s.linkBonus??0,Math.min(9,peak*.16));
  }
  for(const s of scored)s.score+=s.linkBonus??0;
  const positive=scored.filter(s=>s.score>0).sort((a,b)=>b.score-a.score||a.note.path.localeCompare(b.note.path));
  return {ranked:positive.filter(s=>s.score>=Math.max(1,peak*.14)).slice(0,MAX_RELEVANT).map(s=>s.note),matched:positive.length};
}
function readNote(file,maxBytes){
  const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=fstatSync(fd);
    if(!stat.isFile())throw failure("dungeon-not-regular");
    if(stat.size>maxBytes)throw failure("dungeon-file-too-large");
    const bytes=Buffer.alloc(stat.size+1);let n=0;
    while(n<bytes.length){const r=readSync(fd,bytes,n,bytes.length-n,null);if(!r)break;n+=r;}
    const after=fstatSync(fd);
    if(n!==stat.size||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs||after.ctimeMs!==stat.ctimeMs)throw failure("dungeon-file-changed");
    const content=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,n));
    return {content,modifiedAt:new Date(stat.mtimeMs).toISOString(),bytes:n};
  }finally{closeSync(fd);}
}
function candidates(root,rootNotes){
  const result=[];let visited=0;
  const base=resolve(root);
  if(!lstatSync(base).isDirectory()||realpathSync(base)!==base)throw failure("dungeon-invalid-root");
  function walk(dir,prefix,depth){
    if(depth>MAX_DEPTH)throw error();
    for(const e of readdirSync(dir,{withFileTypes:true})){
      if(++visited>MAX_ENTRIES)throw error();
      if(badPart(e.name)||e.isSymbolicLink())continue;
      const file=join(dir,e.name),path=prefix+"/"+e.name;
      if(e.isDirectory()){if(realpathSync(file)===file)walk(file,path,depth+1);continue;}
      if(e.isFile()&&/\.md$/i.test(e.name)&&realpathSync(file)===file)result.push({file,path});
      if(result.length>MAX_FILES)throw error();
    }
  }
  walk(base,"Shared",0);
  for(const [path,file] of Object.entries(rootNotes)){
    if(!Object.hasOwn(ROOT_NOTES,path))continue;
    try{if(lstatSync(file).isFile()&&realpathSync(file)===resolve(file))result.push({file,path});}
    catch(e){if(e.code!=="ENOENT")throw e;}
  }
  return result.sort((a,b)=>a.path.localeCompare(b.path));
}
export function dungeonByteBudget(value){
  if(value===undefined||value==="")return DEFAULT_BUDGET;
  const n=Number(value);
  if(!Number.isInteger(n)||n<4096||n>MAX_BUDGET)throw Error("Invalid MIKAN_DUNGEON_MAX_BYTES");
  return n;
}
export function createDungeonFileSearch({root=DEFAULT_ROOT,rootNotes=ROOT_NOTES,maxBytes=DEFAULT_BUDGET,secretCheck=()=>false}={}){
  const budget=dungeonByteBudget(maxBytes);
  const safe=s=>!containsCredential(s)&&!secretCheck(s);
  function scan(signal){
    signal?.throwIfAborted();
    let list;
    try{list=candidates(root,rootNotes);}catch(e){throw failure(failureCode(e));}
    const notes=[],unavailableReasons={};let unavailable=0,blocked=0,scanned=0;
    for(const item of list){
      signal?.throwIfAborted();
      try{
        if(!safe(item.path)){blocked++;continue;}
        const note=readNote(item.file,Math.min(budget,MAX_SCAN-scanned));
        scanned+=note.bytes;
        // Shared is the approved boundary; explicit retrieval opt-outs still win.
        const normalized=note.content.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n");
        const header=normalized.startsWith("---\n")?normalized.split("\n---",2)[0]:"";
        if(!safe(note.content)||/^\s*(?:scope\s*:\s*['"]?(?:private|review[ _-]*only)|status\s*:\s*['"]?(?:draft|review[ _-]*only|revoked)|retrieval\s*:\s*['"]?(?:none|never|review[ _-]*only)|no[-_]ai\s*:\s*true|review[-_]only\s*:\s*true)\b/im.test(header)){blocked++;continue;}
        notes.push({path:item.path,modifiedAt:note.modifiedAt,content:note.content});
      }catch(e){signal?.throwIfAborted();unavailable++;const code=failureCode(e);unavailableReasons[code]=(unavailableReasons[code]??0)+1;}
    }
    return {notes,unavailableReasons,unavailable,blocked,eligible:list.length-blocked};
  }
  const search=(query,signal,{all=false,maxBytes}={})=>{
    const responseBudget=Number.isSafeInteger(maxBytes)?Math.min(budget,Math.max(0,maxBytes)):budget;
    if(typeof query!=="string"||!query.trim()||query.length>400||!safe(query))throw Object.assign(Error("Invalid Dungeon query"),{code:"dungeon-invalid-query"});
    const {notes,unavailableReasons,unavailable,blocked,eligible}=scan(signal);
    const {ranked,matched}=all?{ranked:notes,matched:notes.length}:rankNotes(notes,query);
    const result={source:"Dungeon / original Obsidian Markdown",coverage:"whole-files",scope:all?"all":"relevant",eligibleFiles:eligible,matchedFiles:matched,selectedFiles:ranked.length,omittedForRelevance:matched-ranked.length,returnedFiles:0,omittedFiles:0,unavailableFiles:unavailable,unavailableReasons,blockedFiles:blocked,completeCollection:false,notes:[]};
    let used=Buffer.byteLength(JSON.stringify(result))+256;
    for(const note of ranked){
      const size=Buffer.byteLength(JSON.stringify(note))+1;
      if(used+size>responseBudget){result.omittedFiles++;continue;}
      used+=size;result.notes.push(note);
    }
    result.returnedFiles=result.notes.length;
    result.completeCollection=all&&result.omittedFiles===0&&unavailable===0&&result.returnedFiles===result.eligibleFiles;
    if(!result.notes.length)result.notice=unavailable?"No complete note returned; some files were unavailable. See unavailableReasons. Do not infer the library is empty.":matched?"No complete eligible note passed relevance/byte limits.":"No relevant eligible notes matched this query. Do not invent content.";
    return result;
  };
  // Rebuild from the same approved, readable files each turn. Stable ordering and
  // no timestamps or body text keep the prefix reusable without stale permissions.
  search.directory=signal=>{
    const {notes,unavailable}=scan(signal);
    const paths=[];
    const directory={paths,omitted:0,unavailable};
    // Reserve enough bytes for counts; skip oversized entries, never cut a path.
    let used=Buffer.byteLength(JSON.stringify(directory))+64;
    for(const note of notes){
      const size=Buffer.byteLength(JSON.stringify(note.path))+1;
      if(used+size>8192){directory.omitted++;continue;}
      paths.push(note.path);used+=size;
    }
    return directory;
  };
  return search;
}
