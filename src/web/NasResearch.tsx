import {useEffect,useState} from "react";
import {Globe,ShieldCheck,Plug} from "lucide-react";
import {MemorySection,MemoryField,MemoryDisclosure} from "./NasMemoryUI";
import type {NasClient,ResearchMode,ResearchEngine} from "./nas-client";
export function NasResearch({client,busy}:{client:NasClient;busy:boolean}){
  const [mode,setMode]=useState<ResearchMode|null>(null),[engine,setEngine]=useState<ResearchEngine>("native"),[working,setWorking]=useState(false),[notice,setNotice]=useState("");
  useEffect(()=>{let live=true;void client.research().then(v=>{if(live){setMode(v.mode);setEngine(v.engine??"legacy");}}).catch(e=>{if(live)setNotice(String(e));});return()=>{live=false;};},[client]);
  async function save(value:ResearchMode,nextEngine=engine){setWorking(true);setNotice("");try{const saved=await client.saveResearch(value,nextEngine);setMode(saved.mode);setEngine(saved.engine??"legacy");setNotice("Saved on Beholder.");}catch(e){setNotice(String(e));}finally{setWorking(false);}}
  async function test(){setWorking(true);setNotice("");try{const result=await client.testResearch();setNotice("SearXNG returned "+result.count+" results.");}catch(e){setNotice(e instanceof Error?e.message:String(e));}finally{setWorking(false);}}
  return <div className="nas-mem-workspace nas-mem-settings"><MemorySection title="Web research" icon={<Globe size={18}/>} description="Search runs on Beholder, independently of your PC. Changes save automatically.">
    <MemoryField label="Mode" help="Choose how much public research Mikan can perform."><select disabled={busy||working||mode===null} value={mode??"off"} onChange={e=>void save(e.target.value as ResearchMode)}><option value="off">Off</option><option value="simple">Simple · search previews / direct reads</option><option value="strict">Strict · larger evidence budget</option></select></MemoryField>
    <MemoryField label="Research engine"><select disabled={busy||working||mode===null} value={engine} onChange={e=>void save(mode??"off",e.target.value as ResearchEngine)}><option value="native">Model-led companion · NVIDIA / GPT-OSS</option><option value="legacy">Legacy planner · compatibility</option></select></MemoryField>
    <MemoryDisclosure title="How research works & privacy" icon={<ShieldCheck size={16}/>}><p>The model-led companion uses the same persona and dialogue for chat and tool-assisted answers. Private recall and knowledge tools stay available with web research off. The model can call public search and webpage reading directly. Outbound queries and URLs are checked for credentials and private identity; only the query or URL goes to SearXNG or public sites. These checks are not a comprehensive privacy guarantee. Other providers use the compatibility planner. Do not send private material to public search.</p>
    <p>Strict mode allows additional tool operations. Both modes share the provider budget. Page reading is best-effort, public HTML/text only.</p></MemoryDisclosure>
    <button className="secondary-action" disabled={busy||working} onClick={()=>void test()}><Plug size={16}/> Test search connection</button>{notice&&<p role="status">{notice}</p>}
  </MemorySection></div>;
}
