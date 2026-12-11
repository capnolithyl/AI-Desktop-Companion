import {openSync,closeSync,fstatSync,readSync,constants} from "node:fs";

export const FOUNDATION_PATHS=Object.freeze({guardian:"/guardian.md",keeper:"/keeper.md"});
const MAX_BYTES=8192;
const blocked=(code,message,status=409)=>Object.assign(Error(message),{code,status});
export function ensureFoundationPrivacy(db){
  db.exec("CREATE TABLE IF NOT EXISTS nas_foundation_private_chats(conversation_id TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE)");
}
export function isFoundationChat(db,id){
  return !!db.prepare("SELECT 1 FROM nas_foundation_private_chats WHERE conversation_id=?").get(id);
}
export function markFoundationChat(db,id){
  db.prepare("INSERT OR IGNORE INTO nas_foundation_private_chats(conversation_id) VALUES(?)").run(id);
}
// Existing Web research Off is the explicit private-chat boundary. Once a chat
// has seen private context, never route its history into a public tool planner.
export function approvedPrivateProvider(config){return config?.provider==="arli"||config?.provider==="custom"&&config?.localInference===true;}
export function foundationPlan(db,id,{enabled,provider,localInference=false,mode}){
  const approved=approvedPrivateProvider({provider,localInference});
  const marked=isFoundationChat(db,id);
  if(marked&&(!enabled||!approved||mode!=="off"))
    throw blocked("foundation-private-chat","This private Foundation conversation requires approved Arli or host-pinned local inference and Web research Off. Use a new chat for public research.");
  if(!enabled||mode!=="off")return false;
  if(!approved)throw blocked("foundation-provider","Foundation context requires the approved Arli or host-pinned local provider.");
  return true;
}
// Private capture is deliberately narrower than ordinary capture. Only owner
// messages in completed, reference-free, host-pinned local turns qualify.
export function foundationOwnerCaptureAllowed({enabled=false,selected,mode,backend,prefs,researched,user,history=[]}){
  const referenceUsed=m=>m?.privateSearchOffered===true||m?.inference?.dungeonUsed===true||
    (m?.inference?.sources?.length??0)>0||(m?.inference?.agentEvidence?.length??0)>0;
  return enabled===true&&selected?.provider==="custom"&&selected.localInference===true&&
    mode==="off"&&backend==="local"&&prefs?.mode==="hindsight"&&prefs.capture===true&&
    user?.role==="user"&&researched?.foundationUsed===true&&!researched.truncated&&
    !researched.dungeonUsed&&!(researched.sources?.length)&&!(researched.agentEvidence?.length)&&
    !referenceUsed(user)&&!history.some(referenceUsed);
}
function readBounded(path){
  const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
  try{
    const st=fstatSync(fd);
    if(!st.isFile()||st.size>MAX_BYTES)throw Error("Invalid Foundation file");
    const b=Buffer.alloc(MAX_BYTES+1);let n=0;
    while(n<b.length){const r=readSync(fd,b,n,b.length-n,null);if(!r)break;n+=r;}
    if(n>MAX_BYTES)throw Error("Foundation exceeds size limit");
    return new TextDecoder("utf-8",{fatal:true}).decode(b.subarray(0,n));
  }finally{closeSync(fd);}
}
// Deliberately a strict flat-scalar frontmatter contract, not a general YAML
// parser. Reject aliases, multiline values, duplicate keys and quoted booleans.
export function parseFoundation(raw,expectedType){
  const lines=raw.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n").split("\n");
  if(lines.shift()!=="---")throw Error("Missing Foundation frontmatter");
  const end=lines.indexOf("---");
  if(end<0)throw Error("Unclosed Foundation frontmatter");
  const props=new Map();
  for(const line of lines.slice(0,end)){
    if(!line.trim()||line.startsWith("#"))continue;
    const m=/^([a-z][a-z0-9_-]*):[ \t]*([a-zA-Z0-9_-]+)[ \t]*$/.exec(line);
    if(!m||props.has(m[1]))throw Error("Unsupported or duplicate Foundation property");
    props.set(m[1],m[2]);
  }
  for(const [k,v] of Object.entries({memory_type:expectedType,status:"approved",scope:"private",retrieval:"startup",startup:"true",auto_index:"false"}))
    if(props.get(k)!==v)throw Error("Foundation approval or scope mismatch");
  if(props.has("tags")||props.has("no-ai")||props.has("review_only"))throw Error("Foundation contains unsupported scope metadata");
  const body=lines.slice(end+1).join("\n").trim();
  if(!body)throw Error("Empty Foundation body");
  return body;
}
export function createFoundationLoader({paths=FOUNDATION_PATHS,secretCheck=()=>false}={}){
  return ()=>{
    try{
      const guardian=parseFoundation(readBounded(paths.guardian),"character-foundation");
      const keeper=parseFoundation(readBounded(paths.keeper),"owner-foundation");
      if([guardian,keeper].some(secretCheck))throw Error("Credential in Foundation");
      return {guardian,keeper,bytes:Buffer.byteLength(guardian)+Buffer.byteLength(keeper)};
    }catch{
      // No raw file text, paths, or parser input in operational diagnostics.
      throw blocked("foundation-unavailable","Approved Foundation notes are unavailable or invalid.");
    }
  };
}
