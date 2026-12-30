// GitHub credentials never enter a model request or workstation worker.
import {createSign} from "node:crypto";
import {readFileSync} from "node:fs";
import {artifactFiles,codingError,jobId} from "./coding-contract.mjs";
const base="https://api.github.com";
export function codingPublisher({repository,appId,installationId,keyFile,fetchImpl=fetch,now=Date.now}={}){
  if(!repository&&!appId&&!installationId&&!keyFile)return null;
  // Deliberately cannot target the companion, games, work repositories, or arbitrary model-selected destinations.
  if(!/^[a-zA-Z0-9-]+\/mikan-coding-sandbox$/.test(repository??"")||!/^\d+$/.test(appId??"")||!/^\d+$/.test(installationId??"")||!keyFile)throw Error("Coding publishing requires a dedicated mikan-coding-sandbox GitHub App installation");
  async function request(path,token,method="GET",body){
    const response=await fetchImpl(base+path,{method,headers:{Authorization:"Bearer "+token,Accept:"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw codingError("GitHub request failed ("+response.status+"); inspect the experiment repository before retrying",502);
    return response.json();
  }
  async function publish({id,files}){
    if(!jobId(id))throw codingError("Invalid job ID");
    files=artifactFiles(files);
    const b64=value=>Buffer.from(JSON.stringify(value)).toString("base64url");
    const issued=Math.floor(now()/1000),header=b64({alg:"RS256",typ:"JWT"}),payload=b64({iat:issued-30,exp:issued+540,iss:appId}),unsigned=header+"."+payload;
    const jwt=unsigned+"."+createSign("RSA-SHA256").update(unsigned).sign(readFileSync(keyFile)).toString("base64url");
    const installation=await request("/app/installations/"+installationId+"/access_tokens",jwt,"POST",{repositories:["mikan-coding-sandbox"],permissions:{contents:"write",pull_requests:"write"}});
    const token=installation.token;if(typeof token!=="string"||!token)throw codingError("GitHub App did not issue a token",502);
    const repo="/repos/"+repository;
    const info=await request(repo,token);
    if(info.private!==true||info.full_name?.toLowerCase()!==repository.toLowerCase()||typeof info.default_branch!=="string")throw codingError("Expected initialized private experiment repository",409);
    const parent=await request(repo+"/git/ref/heads/"+encodeURIComponent(info.default_branch),token);
    const commit=await request(repo+"/git/commits/"+parent.object.sha,token);
    const tree=await request(repo+"/git/trees",token,"POST",{base_tree:commit.tree.sha,tree:files.map(f=>({path:"experiments/"+id+"/"+f.path,mode:"100644",type:"blob",content:f.content}))});
    const next=await request(repo+"/git/commits",token,"POST",{message:"Mikan experiment "+id,tree:tree.sha,parents:[parent.object.sha]});
    const branch="mikan/experiment-"+id;
    await request(repo+"/git/refs",token,"POST",{ref:"refs/heads/"+branch,sha:next.sha});
    const pr=await request(repo+"/pulls",token,"POST",{title:"Mikan experiment "+id,head:branch,base:info.default_branch,draft:true,body:"Owner-approved exact source snapshot. Review and test independently; no automatic merge or deployment."});
    const url=new URL(pr.html_url);
    if(url.origin!=="https://github.com"||!url.pathname.startsWith("/"+repository+"/pull/"))throw codingError("Unexpected GitHub response",502);
    return {url:url.href,branch};
  }
  return {repository,publish};
}
