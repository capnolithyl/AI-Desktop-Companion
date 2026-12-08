import {openSync,closeSync,fstatSync,readSync,constants,lstatSync,readdirSync,realpathSync} from "node:fs";
import {join,resolve} from "node:path";
import {containsCredential} from "./companion-agent.mjs";

// Mount only the approved Shared subtree and optional exact root notes.
const DEFAULT_ROOT="/dungeon-shared";
const ROOT_NOTES=Object.freeze({"Entrance.md":"/dungeon-entrance.md","The First Expedition.md":"/dungeon-expedition.md"});
const DEFAULT_BUDGET=256*1024,MAX_BUDGET=1024*1024,MAX_SCAN=16*1024*1024,MAX_FILES=2048,MAX_ENTRIES=8192,MAX_DEPTH=16;
const badPart=name=>name.startsWith(".")||name.startsWith("@")||/^(?:private|review[ _-]*only)$/i.test(name)||name.includes("\\")||/[\x00-\x1f]/.test(name);
const error=()=>Object.assign(Error("Approved Dungeon Markdown unavailable"),{code:"dungeon-files-unavailable"});
const words=s=>String(s).normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)??[];
const stop=new Set("what which who how when where why can could would should please tell about me my your you the and for from with this that are was were have has does did know remember dungeon note notes vault files markdown information give read show search find".split(" "));
const terms=s=>[...new Set(words(s).filter(w=>!stop.has(w)))].slice(0,32);
function readNote(file,maxBytes){
  const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const stat=fstatSync(fd);
    if(!stat.isFile()||stat.size>maxBytes)return null;
    const bytes=Buffer.alloc(stat.size+1);let n=0;
    while(n<bytes.length){const r=readSync(fd,bytes,n,bytes.length-n,null);if(!r)break;n+=r;}
    const after=fstatSync(fd);
    if(n!==stat.size||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs||after.ctimeMs!==stat.ctimeMs)return null;
    const content=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,n));
    return {content,modifiedAt:new Date(stat.mtimeMs).toISOString(),bytes:n};
  }finally{closeSync(fd);}
}
function candidates(root,rootNotes){
  const result=[];let visited=0;
  const base=resolve(root);
  if(!lstatSync(base).isDirectory()||realpathSync(base)!==base)throw error();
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
  return (query,signal,{all=false}={})=>{
    if(typeof query!=="string"||!query.trim()||query.length>400||!safe(query))throw Error("Invalid Dungeon query");
    signal?.throwIfAborted();
    const list=candidates(root,rootNotes),q=terms(query);
    const notes=[];let unavailable=0,blocked=0,scanned=0;
    for(const item of list){
      signal?.throwIfAborted();
      try{
        if(!safe(item.path)){blocked++;continue;}
        const note=readNote(item.file,Math.min(budget,MAX_SCAN-scanned));
        if(!note){unavailable++;continue;}
        scanned+=note.bytes;
        // Shared is the approved boundary; explicit retrieval opt-outs still win.
        const normalized=note.content.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n");
        const header=normalized.startsWith("---\n")?normalized.split("\n---",2)[0]:"";
        if(!safe(note.content)||/^\s*(?:scope\s*:\s*['"]?(?:private|review[ _-]*only)|status\s*:\s*['"]?(?:draft|review[ _-]*only|revoked)|retrieval\s*:\s*['"]?(?:none|never|review[ _-]*only)|no[-_]ai\s*:\s*true|review[-_]only\s*:\s*true)\b/im.test(header)){blocked++;continue;}
        const pathWords=new Set(words(item.path)),bodyWords=new Set(words(note.content));
        const score=q.reduce((n,w)=>n+(pathWords.has(w)?12:0)+(bodyWords.has(w)?1:0),0);
        if(all||score>0)notes.push({path:item.path,modifiedAt:note.modifiedAt,content:note.content,score});
      }catch(e){signal?.throwIfAborted();unavailable++;}
    }
    notes.sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path));
    const result={source:"Dungeon / original Obsidian Markdown",coverage:"whole-files",scope:all?"all":"relevant",eligibleFiles:list.length-blocked,matchedFiles:notes.length,returnedFiles:0,omittedFiles:0,unavailableFiles:unavailable,blockedFiles:blocked,completeCollection:false,notes:[]};
    let used=Buffer.byteLength(JSON.stringify(result))+256;
    for(const {score,...note} of notes){
      const size=Buffer.byteLength(JSON.stringify(note))+1;
      if(used+size>budget){result.omittedFiles++;continue;}
      used+=size;result.notes.push(note);
    }
    result.returnedFiles=result.notes.length;
    result.completeCollection=all&&result.omittedFiles===0&&unavailable===0&&result.returnedFiles===result.eligibleFiles;
    if(!result.notes.length)result.notice="No complete eligible note matched within the configured byte budget. Do not invent content.";
    return result;
  };
}
