import {createHash} from "node:crypto";
export const CODING_LIMITS=Object.freeze({steps:48,wallMs:15*60*1000,commandMs:60000,outputChars:6000,files:24,artifactBytes:65536,historyChars:32000});
export const CODING_PROTOCOL=2;
export const CODING_BUDGET=Object.freeze({minSteps:1,maxSteps:120,minMinutes:1,maxMinutes:30});
export const codingError=(message,status=400)=>Object.assign(Error(message),{status});
export const jobId=id=>typeof id==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
export function artifactPath(path){
  // Only ordinary source/document file names. No hidden paths, VCS metadata, workflows or traversal.
  return typeof path==="string"&&path.length<=180&&path.split("/").every(p=>/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,79}$/.test(p)&&p!=="node_modules"&&p!=="target"&&p!=="dist");
}
export function artifactFiles(files){
  if(!Array.isArray(files)||!files.length||files.length>CODING_LIMITS.files)throw codingError("Select 1–24 source files");
  const seen=new Set();let bytes=0;
  const clean=files.map(f=>{
    if(!artifactPath(f?.path)||seen.has(f.path)||typeof f.content!=="string"||f.content.includes("\0"))throw codingError("Invalid or duplicate artifact file");
    seen.add(f.path);bytes+=Buffer.byteLength(f.content);
    return {path:f.path,content:f.content};
  }).sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
  if(bytes>CODING_LIMITS.artifactBytes)throw codingError("Artifact exceeds 64 KiB");
  // A file cannot also be a directory.
  for(const p of seen)for(const q of seen)if(p!==q&&q.startsWith(p+"/"))throw codingError("Conflicting artifact paths");
  return clean;
}
export function artifactDigest(files){return createHash("sha256").update(JSON.stringify(artifactFiles(files))).digest("hex");}
export function artifactPaths(paths){
  if(!Array.isArray(paths)||!paths.length||paths.length>CODING_LIMITS.files||paths.some(p=>!artifactPath(p))||new Set(paths).size!==paths.length)throw codingError("Invalid artifact path list");
  return paths;
}

export function codingBudget({steps,wallMs}={},defaults=CODING_LIMITS){
  const budget={steps:steps??defaults.steps,wallMs:wallMs??defaults.wallMs};
  if(!Number.isInteger(budget.steps)||budget.steps<CODING_BUDGET.minSteps||budget.steps>CODING_BUDGET.maxSteps||
    !Number.isInteger(budget.wallMs)||budget.wallMs<CODING_BUDGET.minMinutes*60000||budget.wallMs>CODING_BUDGET.maxMinutes*60000)
    throw codingError("Choose 1–120 steps and 1–30 minutes");
  return budget;
}
