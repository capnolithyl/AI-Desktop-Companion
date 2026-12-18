const status = document.getElementById("status");
const data = document.getElementById("data");
const nameField = document.getElementById("projectName");
const savedKey = "mikan-explicit-projects-v1";
let captured = [];
function savedProjects(){
  try{return JSON.parse(localStorage.getItem(savedKey)||"[]");}catch(e){return [];}
}
function update(){
  const unique=new Map();
  for(const item of [...savedProjects(),...captured])if(!unique.has(item.url))unique.set(item.url,item);
  const items=[...unique.values()].sort((a,b)=>Number(b.url.endsWith("/project"))-Number(a.url.endsWith("/project"))).slice(0,100);
  data.value=items.length?JSON.stringify({schema:"mikan-chatgpt-sidebar",version:1,links:items}):"";
  return items;
}
async function activeTab(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id||new URL(tab.url).origin!=="https://chatgpt.com")throw Error("Open chatgpt.com first.");
  return tab;
}
document.getElementById("scan").onclick=async()=>{
  try{
    const tab=await activeTab();
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
      const projects=[],chats=[],seen=new Set();
      const nav="nav, aside, [role=navigation], #stage-slideover-sidebar, [data-testid*=sidebar]";
      let projectCandidates=0;
      for(const a of document.querySelectorAll("a[href], [role=link][data-href]")){
        if(!a.getClientRects().length||getComputedStyle(a).visibility==="hidden")continue;
        let u;try{u=new URL(a.getAttribute("href")||a.getAttribute("data-href"),location.origin);}catch(e){continue;}
        if(u.origin!=="https://chatgpt.com"||u.username||u.password)continue;
        const path=u.pathname.replace(/\/$/,"");
        const project=/^\/g\/g-p-[A-Za-z0-9_-]{1,200}(?:\/project)?$/.test(path);
        if(project)projectCandidates++;
        const chat=/^\/(?:c\/[A-Za-z0-9_-]{1,128}|g\/g-[A-Za-z0-9_-]{1,200}\/c\/[A-Za-z0-9_-]{1,128})$/.test(path);
        if(!project&&(!chat||!a.closest(nav)))continue;
        const title=(a.innerText||a.getAttribute("aria-label")||a.getAttribute("title")||a.textContent||"").trim().slice(0,180);
        const url=u.origin+path+(project&&!path.endsWith("/project")?"/project":"");
        if(title&&!seen.has(url)){seen.add(url);(project?projects:chats).push({title,url});}
      }
      return {links:[...projects,...chats].slice(0,100),projectCandidates};
    }});
    captured=result?.links||[];
    const items=update(),projects=items.filter(x=>x.url.endsWith("/project")).length;
    status.textContent=projects+" projects, "+(items.length-projects)+" chats. "+(projects?"":"If project links are buttons, open each project and use Add open project. ")+"Visible project link candidates: "+(result?.projectCandidates||0)+".";
  }catch(e){status.textContent=e.message||"Could not capture sidebar.";}
};
document.getElementById("addProject").onclick=async()=>{
  try{
    const tab=await activeTab(),u=new URL(tab.url),path=u.pathname.replace(/\/$/,"");
    if(!/^\/g\/g-p-[A-Za-z0-9_-]{1,200}(?:\/project)?$/.test(path))throw Error("Open a project landing page (not a chat inside it), then reopen the extension.");
    const title=nameField.value.trim().slice(0,180);
    if(!title)throw Error("Enter the project name first.");
    const url=u.origin+path+(path.endsWith("/project")?"":"/project");
    const next=[{title,url},...savedProjects().filter(x=>x.url!==url)].slice(0,60);
    localStorage.setItem(savedKey,JSON.stringify(next));nameField.value="";update();
    status.textContent="Project saved locally. Capture sidebar to combine it with recent chats.";
  }catch(e){status.textContent=e.message||"Could not save project.";}
};
document.getElementById("clearProjects").onclick=()=>{localStorage.removeItem(savedKey);update();status.textContent="Manually saved projects cleared. Rescan for current links.";};
document.getElementById("copy").onclick=async()=>{
  if(!data.value)return;
  try{await navigator.clipboard.writeText(data.value);status.textContent="Copied. Paste into Mikan Launcher.";}
  catch(e){data.focus();data.select();status.textContent="Copy the selected snapshot using your device's copy action.";}
};
update();
