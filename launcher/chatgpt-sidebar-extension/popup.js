const status = document.getElementById("status");
const data = document.getElementById("data");
document.getElementById("scan").onclick = async () => {
  data.value = "";
  try {
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    if (!tab?.id || new URL(tab.url).origin !== "https://chatgpt.com") throw Error("Open chatgpt.com first.");
    const [{result}] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
      const out=[],seen=new Set();
      for(const a of document.querySelectorAll("nav a[href], aside a[href], [role=navigation] a[href]")){
        if(!a.getClientRects().length || getComputedStyle(a).visibility==="hidden") continue;
        const u=new URL(a.href);
        if(u.origin!=="https://chatgpt.com" || u.username || u.password)continue;
        const path=u.pathname.replace(/\/$/,"");
        if(!/^\/(?:c\/[A-Za-z0-9_-]{1,128}|g\/g-p-[A-Za-z0-9_-]{1,200}\/project|g\/g-[A-Za-z0-9_-]{1,200}\/c\/[A-Za-z0-9_-]{1,128})$/.test(path))continue;
        const title=(a.innerText||a.getAttribute("aria-label")||"").trim().slice(0,180),url=u.origin+path;
        if(title&&!seen.has(url)){seen.add(url);out.push({title,url});}
        if(out.length===100)break;
      }
      return out;
    }});
    if(!result?.length)throw Error("No visible project or chat links found. Expand the sidebar and retry.");
    data.value=JSON.stringify({schema:"mikan-chatgpt-sidebar",version:1,links:result});
    status.textContent=result.length+" links captured. This is a snapshot, not live sync.";
  } catch(e){status.textContent=e.message||"Could not capture sidebar.";}
};
document.getElementById("copy").onclick=async()=>{
  if(!data.value)return;
  try{await navigator.clipboard.writeText(data.value);status.textContent="Copied. Paste privately into Mikan Launcher."; }
  catch(e){data.focus();data.select();status.textContent="Press Ctrl+C to copy the selected snapshot.";}
};
