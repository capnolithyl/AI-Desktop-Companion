// Private, single-collector hardware status. No inference, network calls or shell execution.
import {readFileSync, lstatSync} from "node:fs";
import {timingSafeEqual} from "node:crypto";
const speeds=[2.5,5,8,16,32,64,128], widths=[1,2,4,8,16,32];
const maxAge=180, capacity=1440;
const fields=["version","id","time","status","width","speed","busy","expected_width","expected_speed"];
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
export function validReport(r,now){
  if(!r||typeof r!=="object"||Array.isArray(r)||Object.keys(r).length!==fields.length||!fields.every(k=>Object.hasOwn(r,k)))return false;
  if(r.version!==1||typeof r.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(r.id)
    ||!integer(r.time,0,now+30)||!widths.includes(r.expected_width)||!speeds.includes(r.expected_speed)
    ||!(r.width===null||integer(r.width,1,32))||!(r.speed===null||speeds.includes(r.speed))
    ||!(r.busy===null||integer(r.busy,0,100)))return false;
  const active=r.busy!==null&&r.busy>=20, link=r.width!==null&&r.speed!==null;
  const reduced=link&&(r.width<r.expected_width||r.speed<r.expected_speed);
  if(r.status==="healthy")return active&&link&&!reduced;
  if(r.status==="degraded"||r.status==="suspect")return active&&reduced;
  if(r.status==="idle_or_unknown")return link&&!active;
  if(r.status==="unknown_link")return !link;
  return r.status==="unknown_device";
}
export function createSentinel({db,tokenFile,now=()=>Math.floor(Date.now()/1000)}){
  db.exec("CREATE TABLE IF NOT EXISTS nas_sentinel_reports(id TEXT PRIMARY KEY, observed INTEGER NOT NULL, payload TEXT NOT NULL); CREATE INDEX IF NOT EXISTS nas_sentinel_observed ON nas_sentinel_reports(observed); CREATE TABLE IF NOT EXISTS nas_sentinel_state(id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL)");
  const readState=()=>JSON.parse(db.prepare("SELECT payload FROM nas_sentinel_state WHERE id=1").get()?.payload??"{}");
  const secret=()=>{
    if(!tokenFile)return null;
    try{
      const st=lstatSync(tokenFile);
      if(!st.isFile()||(st.mode&0o077)!==0||st.size>128)return null;
      const value=readFileSync(tokenFile,"utf8").trim();
      return /^[0-9a-f]{64}$/.test(value)?value:null;
    }catch{return null;}
  };
  function authorized(header){
    const value=secret();
    if(!value||typeof header!=="string"||header.length!==71)return false;
    const expected=Buffer.from("Bearer "+value), actual=Buffer.from(header);
    return actual.length===expected.length&&timingSafeEqual(actual,expected);
  }
  function ingest(r){
    const t=now();
    if(!validReport(r,t))return 400;
    // Canonicalize field ordering and compare duplicates before updating state.
    r=Object.fromEntries(fields.map(k=>[k,r[k]]));
    const payload=JSON.stringify(r);
    db.exec("BEGIN IMMEDIATE");
    try{
      const old=db.prepare("SELECT payload FROM nas_sentinel_reports WHERE id=?").get(r.id);
      if(old){db.exec("COMMIT");return old.payload===payload?201:409;}
      db.prepare("INSERT INTO nas_sentinel_reports VALUES(?,?,?)").run(r.id,r.time,payload);
      const state=readState();
      if(!state.latest||r.time>state.latest.time){
        state.latest=r;
        // Backfilled observations are history, not a current incident. An idle,
        // unknown, or suspect sample never clears a previously confirmed fault.
        if(t-r.time<=maxAge){
          if(r.status==="degraded"&&!state.incident){
            state.incident={since:r.time,report:r};
            state.event={id:r.id,kind:"degraded",time:r.time,report:r};
          }else if(r.status==="healthy"){
            state.lastHealthy=r;
            if(state.incident){
              state.event={id:r.id,kind:"recovered",time:r.time,report:r};
              state.incident=null;
            }
          }
        }
        db.prepare("INSERT INTO nas_sentinel_state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload").run(JSON.stringify(state));
      }
      db.exec("DELETE FROM nas_sentinel_reports WHERE id IN (SELECT id FROM nas_sentinel_reports ORDER BY observed DESC,id DESC LIMIT -1 OFFSET "+capacity+")");
      db.exec("COMMIT");return 201;
    }catch(e){db.exec("ROLLBACK");throw e;}
  }
  function view(){
    const s=readState(),t=now(),age=s.latest?Math.max(0,t-s.latest.time):null;
    return {enabled:!!secret(),fresh:age!==null&&age<=maxAge,ageSeconds:age,
      latest:s.latest??null,incident:s.incident??null,lastHealthy:s.lastHealthy??null,event:s.event??null};
  }
  return {authorized,ingest,view,enabled:()=>!!secret()};
}
