// Run from a checked-out companion repo with npm ci and Playwright installed.
// Optional: PLAYWRIGHT_MODULE=/path/to/playwright CHROMIUM_PATH=/path/to/chromium
// No production server, credentials, filesystem data, or inference is used.
import assert from "node:assert/strict";
import {randomBytes,randomUUID} from "node:crypto";
import {createServer} from "node:http";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {DatabaseSync} from "node:sqlite";
import {createRequire} from "node:module";
import {build} from "esbuild";
import {createSentinel} from "./sentinel.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const dir=mkdtempSync(join(tmpdir(),"sentinel-browser-"));
const tokenFile=join(dir,"token"),token=randomBytes(32).toString("hex"),owner=randomBytes(32).toString("hex");
writeFileSync(tokenFile,token,{mode:0o600});
const db=new DatabaseSync(join(dir,"test.sqlite"));
let now=Math.floor(Date.now()/1000), sentinel=createSentinel({db,tokenFile,now:()=>now});
let browser, server, origin, requests=0, unexpected=[], errors=[];
const checks=[];
const pass=name=>{checks.push(name);console.log("PASS "+name);};
try{
  const bundle=await build({stdin:{contents:`
    import {createRoot} from "react-dom/client";
    import {useState} from "react";
    import {NasSentinel} from "./src/web/NasSentinel";
    import {NasClient} from "./src/web/nas-client";
    const client=new NasClient(${JSON.stringify(owner)});
    function Harness(){
      const [busy,setBusy]=useState(false);
      return <><button onClick={()=>setBusy(v=>!v)}>Toggle competing toast</button><NasSentinel client={client} toastBusy={busy}/></>;
    }
    createRoot(document.getElementById("root")).render(<Harness/>);
  `,resolveDir:root,loader:"tsx"},bundle:true,write:false,platform:"browser",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'}});
  const js=bundle.outputFiles[0].text;
  // Minimal loopback adapter for the production receiver; no full NAS or updater.
  server=createServer(async(req,res)=>{
    const send=(code,value,type="application/json")=>{res.writeHead(code,{"Content-Type":type,"Cache-Control":"no-store"});res.end(type==="application/json"?JSON.stringify(value):value);};
    try{
      if(req.url==="/"&&req.method==="GET")return send(200,'<!doctype html><html><body><div id="root"></div><script src="/bundle.js"></script></body></html>',"text/html");
      if(req.url==="/bundle.js")return send(200,js,"text/javascript");
      if(req.url==="/favicon.ico")return send(204,"","text/plain");
      if(req.url==="/api/sentinel"){
        if(req.headers.authorization!=="Bearer "+owner)return send(401,{error:"Unauthorized"});
        if(req.method!=="GET")return send(405,{error:"Read-only"});
        requests++;return send(200,sentinel.view());
      }
      if(req.url==="/v1/reports"){
        if(!sentinel.authorized(req.headers.authorization))return send(401,{error:"Unauthorized"});
        if(req.method!=="POST")return send(405,{error:"Write-only"});
        let body="";for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413,{});}
        return send(sentinel.ingest(JSON.parse(body)),{});
      }
      unexpected.push(req.method+" "+req.url);return send(404,{});
    }catch(e){errors.push(String(e));send(500,{});}
  });
  await new Promise((ok,fail)=>server.listen(0,"127.0.0.1",ok).once("error",fail));
  origin="http://127.0.0.1:"+server.address().port;
  const get=key=>fetch(origin+"/api/sentinel",{headers:{Authorization:"Bearer "+key}});
  const post=(r,key=token)=>fetch(origin+"/v1/reports",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify(r)});
  const report=async(status,extra={})=>{
    const r={version:1,id:randomUUID(),time:++now,status,width:16,speed:32,busy:100,expected_width:16,expected_speed:32,...extra};
    assert.equal((await post(r)).status,201);return r;
  };
  assert.equal((await get(token)).status,401);
  assert.equal((await post({},owner)).status,401);
  pass("separate synthetic collector and browser credentials");
  browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const context=await browser.newContext();
  await context.route("**/*",route=>{const url=route.request().url();if(url.startsWith(origin+"/"))return route.continue();unexpected.push(url);return route.abort();});
  const page=await context.newPage();
  page.on("pageerror",e=>errors.push(String(e)));
  // Advance only the browser clock for later polls; backend freshness clock is separate.
  await page.clock.install();
  const notice=page.getByRole("status");
  const waitPoll=async(action,p=page)=>{
    const [response]=await Promise.all([p.waitForResponse(r=>r.url()===origin+"/api/sentinel"&&r.status()===200),action()]);
    await response.finished();
    // Let fetch promises, React state update, and browser paint settle.
    await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
  };
  const tick=()=>waitPoll(()=>page.clock.runFor(15000));
  const absent=async()=>assert.equal(await notice.count(),0);
  const visible=async(fragment)=>{
    await notice.waitFor({state:"visible"});assert.equal(await notice.count(),1);
    assert.ok((await notice.innerText()).includes(fragment),await notice.innerText());
  };
  await report("healthy");
  await waitPoll(()=>page.goto(origin));
  await absent();pass("healthy GPU produces no toast");
  await report("suspect",{width:4});
  await tick();await absent();assert.equal(sentinel.view().incident,null);pass("first suspect observation suppressed");
  const fault=await report("degraded",{width:4});
  const t=Date.now();
  await tick();await visible("confirmed reduced GPU PCIe link (32 GT/s ×4; expected 32 GT/s ×16)");
  assert.ok(await notice.evaluate(el=>el.classList.contains("warning")));
  assert.equal(sentinel.view().event.id,fault.id);
  pass("confirmed fault appears automatically on 15-second polling (accelerated clock, "+(Date.now()-t)+" ms wall time)");
  await report("degraded",{width:4});
  assert.equal((await post(fault)).status,201);
  await tick();await visible("confirmed reduced");
  assert.equal(sentinel.view().event.id,fault.id);pass("repeat reports and duplicate delivery retain a single incident/toast");
  await report("idle_or_unknown",{width:16,speed:2.5,busy:2});
  sentinel=createSentinel({db,tokenFile,now:()=>now});
  await tick();await visible("confirmed reduced");
  assert.equal(sentinel.view().incident.report.id,fault.id);pass("idle downshift retains warning and incident across receiver reconstruction");
  const tab=await context.newPage();tab.on("pageerror",e=>errors.push(String(e)));
  await waitPoll(()=>tab.goto(origin),tab);
  await tab.getByRole("status").waitFor({state:"visible"});
  await page.getByRole("button",{name:"Dismiss Sentinel notice"}).click();
  await notice.waitFor({state:"detached"});
  await tab.getByRole("status").waitFor({state:"detached"});
  assert.equal(await page.evaluate(()=>localStorage.getItem("mikan-sentinel-dismissed-event")),fault.id);
  await report("degraded",{width:4});await tick();await absent();
  await waitPoll(()=>page.reload());await absent();await tab.close();
  pass("dismissal survives further faults, polling, reload and synchronizes across tabs");
  await page.getByRole("button",{name:"Toggle competing toast"}).click();
  const recovered=await report("healthy");await tick();await absent();
  assert.equal(sentinel.view().incident,null);assert.equal(sentinel.view().event.id,recovered.id);
  await page.getByRole("button",{name:"Toggle competing toast"}).click();
  await visible("GPU PCIe link recovered to 32 GT/s ×16 under load");
  assert.equal(await notice.evaluate(el=>el.classList.contains("warning")),false);
  pass("loaded recovery clears incident and new recovery toast waits for competing notice");
  await page.getByRole("button",{name:"Dismiss Sentinel notice"}).click();
  await notice.waitFor({state:"detached"});
  await report("healthy");await tick();await absent();await waitPoll(()=>page.reload());await absent();
  pass("recovery dismissal persists and repeated healthy reports do not notify");
  await report("degraded",{width:4});await tick();await visible("confirmed reduced");
  now+=181;await tick();await visible("Latest telemetry is stale or unavailable; this is a historical observation.");
  pass("new fault alerts again; stale telemetry is labeled historical");
  // Also prove the unmodified real-time browser interval, not only virtual time.
  await page.getByRole("button",{name:"Dismiss Sentinel notice"}).click();
  const realTab=await context.newPage();
  realTab.on("pageerror",e=>errors.push(String(e)));
  await waitPoll(()=>realTab.goto(origin),realTab);
  assert.equal(await realTab.getByRole("status").count(),0);
  const realStart=performance.now();
  await report("healthy");
  await waitPoll(()=>Promise.resolve(),realTab);
  const realNotice=realTab.getByRole("status");
  await realNotice.waitFor({state:"visible"});
  assert.ok((await realNotice.innerText()).includes("GPU PCIe link recovered"));
  const realElapsed=performance.now()-realStart;
  assert.ok(realElapsed>=12000&&realElapsed<30000,"real poll elapsed "+realElapsed);
  pass("unaccelerated browser interval delivered recovery in "+(realElapsed/1000).toFixed(2)+" seconds");
  await realTab.close();
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  pass("no inference traffic, external requests or browser/server errors ("+requests+" status reads)");
  console.log(checks.length+"/"+checks.length+" browser integration checks passed");
}finally{
  await browser?.close();
  if(server)await new Promise(ok=>server.close(ok));
  db.close();rmSync(dir,{recursive:true,force:true});
}
