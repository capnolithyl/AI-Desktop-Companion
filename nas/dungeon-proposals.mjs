import {randomUUID,createHash} from "node:crypto";
import {lstatSync,realpathSync,readdirSync,writeFileSync,linkSync,unlinkSync,readFileSync,openSync,closeSync,fstatSync,constants} from "node:fs";
import {join,resolve} from "node:path";
import {containsCredential} from "./companion-agent.mjs";
import {isFoundationChat} from "./foundation.mjs";

const fail=(status,message)=>Object.assign(Error(message),{status});
const hash=text=>createHash("sha256").update(text).digest("hex");
const MAX_BODY=12000,MAX_BATCH=4,MAX_PENDING=40,MAX_ROWS=200;
const header="---\nscope: private\nstatus: approved\nretrieval: manual\nstartup: false\nauto_index: false\nmemory_type: proposal\n---\n\n";
const rowView=row=>({id:row.id,conversationId:row.conversation_id,title:row.title,reason:row.reason,markdown:row.markdown,filename:row.filename,digest:row.digest,status:row.status,createdAt:row.created_at,resolvedAt:row.resolved_at});
const safeTitle=t=>typeof t==="string"&&t.trim().length>0&&t.length<=100&&!/[\x00-\x1f\x7f/\\]/.test(t)&&!t.includes("..");
function legacyFileName(title,id){
  const slug=title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,65)||"note";
  return "mikan-"+slug+"-"+id+".md";
}
// Preserve human titles on SMB/Windows/Obsidian, without path characters,
// hidden names, reserved device names or trailing periods. Old UUID names
// remain valid for pending drafts and are never migrated or renamed.
function readableStem(title){
  let value=title.normalize("NFC").replace(/[–—]/g,"-").replace(/[<>:"/\\|?*]/g," ").replace(/[\x00-\x1f\x7f]/g," ").replace(/\s+/g," ").replace(/^[.\s]+|[.\s]+$/g,"").trim().replace(/\.md$/i,"").replace(/[.\s]+$/g,"");
  value=Array.from(value).slice(0,80).join("").replace(/[.\s]+$/g,"")||"Mikan note";
  // Reserve enough UTF-8 bytes for the full collision suffix on NAS filesystems.
  while(Buffer.byteLength(value)>180)value=Array.from(value).slice(0,-1).join("");
  value=value.replace(/[.\s]+$/g,"")||"Mikan note";
  if(/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(value))value="Note - "+value;
  return value;
}
const readableNames=(title,id)=>[readableStem(title)+".md",readableStem(title)+" ("+id.slice(0,8)+").md",readableStem(title)+" ("+id+").md"];
const validFilename=row=>[...readableNames(row.title,row.id),legacyFileName(row.title,row.id)].includes(row.filename);
const nameKey=value=>value.normalize("NFC").toLowerCase();
function chooseFilename(db,root,title,id){
  const used=new Set(db.prepare("SELECT filename FROM nas_dungeon_proposals").all().map(row=>nameKey(row.filename)));
  const dir=outputDirectory(root);
  if(dir)try{for(const name of readdirSync(dir))used.add(nameKey(name));}catch{throw fail(409,"Could not inspect Approved Drafts filenames");}
  const filename=readableNames(title,id).find(name=>!used.has(nameKey(name)));
  if(!filename)throw fail(409,"Could not reserve a unique draft filename");
  return filename;
}
function outputDirectory(root){
  if(!root)return null;
  const dir=resolve(root);
  try{return lstatSync(dir).isDirectory()&&realpathSync(dir)===dir?dir:null;}catch{return null;}
}
// A new file only. Publish atomically without replacing existing content.
// Recover from a crash after the link succeeded but before recording approval.
function publish(root,row){
  const dir=outputDirectory(root);
  if(!dir)throw fail(409,"Approved Drafts mount is not available");
  // Refuse a new case-insensitive conflict introduced after staging.
  try{if(readdirSync(dir).some(name=>name!==row.filename&&nameKey(name)===nameKey(row.filename)))throw Error("collision");}
  catch{throw fail(409,"Draft filename conflicts with an existing file or could not be checked; no file was changed");}
  const target=join(dir,row.filename),temp=join(dir,".mikan-"+randomUUID()+".tmp");
  const exact=()=>{
    let fd;
    try{
      fd=openSync(target,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      const st=fstatSync(fd);
      return st.isFile()&&st.size===Buffer.byteLength(row.markdown)&&readFileSync(fd,"utf8")===row.markdown;
    }catch{return false;}finally{if(fd!==undefined)closeSync(fd);}
  };
  try{
    writeFileSync(temp,row.markdown,{mode:0o600,flag:"wx"});
    try{linkSync(temp,target);}catch(e){if(e.code!=="EEXIST"||!exact())throw e;}
  }catch{throw fail(409,"Could not publish a new Markdown file; existing files were not overwritten");}
  finally{try{unlinkSync(temp);}catch{}}
}
export function createDungeonProposals({db,outputRoot=null,secretCheck=()=>false,now=Date.now}){
  db.exec("CREATE TABLE IF NOT EXISTS nas_dungeon_proposals(id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, title TEXT NOT NULL, reason TEXT NOT NULL, markdown TEXT NOT NULL, filename TEXT NOT NULL UNIQUE, digest TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')), created_at INTEGER NOT NULL, resolved_at INTEGER)");
  const safe=v=>typeof v==="string"&&!containsCredential(v)&&!secretCheck(v);
  const list=()=>({enabled:true,canPublish:!!outputDirectory(outputRoot),destination:"Private/The Guardian/Approved Drafts",items:db.prepare("SELECT * FROM nas_dungeon_proposals ORDER BY created_at DESC,id DESC LIMIT 200").all().map(rowView)});
  function stage(conversationId,drafts,{previewDb=null}={}){
    if(!isFoundationChat(previewDb??db,conversationId))throw fail(403,"Private Foundation conversation required");
    if(!Array.isArray(drafts)||drafts.length<1||drafts.length>MAX_BATCH)throw fail(400,"Submit one to four new-note drafts");
    const entries=drafts.map(d=>{
      if(!d||!safeTitle(d.title)||!safe(d.title)||!safe(d.reason)||d.reason.length>500||!d.reason.trim()||!safe(d.markdown)||!d.markdown.trim()||Buffer.byteLength(d.markdown)>MAX_BODY||/^\s*(?:\uFEFF)?\s*---(?:\r?\n|$)/.test(d.markdown)||d.markdown.includes("\0"))throw fail(400,"Invalid draft; provide Markdown body only, no frontmatter or credentials");
      const title=d.title.trim(),reason=d.reason.trim(),markdown=header+d.markdown.trim()+"\n";
      return {title,reason,markdown,digest:hash(markdown)};
    });
    const results=[];
    db.exec("BEGIN IMMEDIATE");
    try{
      // Exercise normal validation, naming and insertion, then roll back atomically.
      if(previewDb)db.prepare("INSERT INTO conversations(id,title,created_at,updated_at) VALUES(?,?,?,?)").run(conversationId,"Lab",now(),now());
      for(const e of entries){
        const existing=db.prepare("SELECT * FROM nas_dungeon_proposals WHERE conversation_id=? AND digest=? AND status='pending'").get(conversationId,e.digest);
        if(existing){results.push({id:existing.id,title:existing.title,status:"pending",filename:existing.filename});continue;}
        if(db.prepare("SELECT count(*) n FROM nas_dungeon_proposals WHERE status='pending'").get().n>=MAX_PENDING||db.prepare("SELECT count(*) n FROM nas_dungeon_proposals").get().n>=MAX_ROWS)throw fail(409,"Proposal queue is full");
        const id=randomUUID(),filename=chooseFilename(db,outputRoot,e.title,id);
        db.prepare("INSERT INTO nas_dungeon_proposals(id,conversation_id,title,reason,markdown,filename,digest,status,created_at) VALUES(?,?,?,?,?,?,?,'pending',?)").run(id,conversationId,e.title,e.reason,e.markdown,filename,e.digest,now());
        results.push({id,title:e.title,status:"pending",filename});
      }
      db.exec(previewDb?"ROLLBACK":"COMMIT");
    }catch(e){db.exec("ROLLBACK");throw e;}
    return {proposals:results,status:"pending owner review",notice:"Drafts staged only. No vault files created or changed. Owner reviews exact Markdown in Dungeon proposals settings."};
  }
  function review({id,digest,action,confirm}={}){
    if(confirm!==true||!["approve","reject"].includes(action)||typeof id!=="string"||! /^[a-f0-9-]{36}$/.test(id)||typeof digest!=="string"||! /^[a-f0-9]{64}$/.test(digest))throw fail(400,"Explicit review of a specific draft is required");
    const row=db.prepare("SELECT * FROM nas_dungeon_proposals WHERE id=?").get(id);
    if(!row||row.digest!==digest||row.status!=="pending")throw fail(409,"Draft changed or already reviewed; refresh");
    if(action==="approve"){
      if(!safe(row.markdown)||!safe(row.title)||!safe(row.reason)||!validFilename(row)||hash(row.markdown)!==row.digest)throw fail(409,"Draft no longer passes validation");
      publish(outputRoot,row);
    }
    db.prepare("UPDATE nas_dungeon_proposals SET status=?,resolved_at=? WHERE id=? AND status='pending'").run(action==="approve"?"approved":"rejected",now(),id);
    return list();
  }
  function dismiss(id){
    if(typeof id!=="string")throw fail(400,"Invalid draft ID");
    db.prepare("DELETE FROM nas_dungeon_proposals WHERE id=? AND status IN ('approved','rejected')").run(id);
    return list();
  }
  return {list,stage,review,dismiss};
}
