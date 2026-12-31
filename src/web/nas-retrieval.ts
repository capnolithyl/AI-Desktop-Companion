import type {NasInference,NasRetrievalEvent,NasSource} from "./nas-client";

const plural=(n:number,word:string)=>n+" "+word+(n===1?"":"s");
const eventLabels:Record<NasRetrievalEvent["tool"],string>={
  find_knowledge:"Knowledge search",read_knowledge:"Knowledge retrieval",
  read_dungeon:"Dungeon whole-note read",search_dungeon:"Dungeon excerpt search",
  search_web:"Web search",request_public_search:"Approved web search",read_webpage:"Webpage retrieval"
};
export const sourceKind=(source:NasSource)=>source.kind==="notion"?"Notion":source.kind==="cached-web"?"Cached web excerpt":source.kind==="preview"?"Web search preview":source.fromCache?"Cached webpage":"Webpage excerpt";
const eventDescription=(event:NasRetrievalEvent)=>{
  const label=eventLabels[event.tool];
  if(!label)return null;
  if(event.status==="unsuccessful")return label+" · no successful result";
  if(event.tool==="read_dungeon")return label+" · "+plural(event.count,"complete note");
  if(event.tool==="search_dungeon")return label+" · "+plural(event.count,"excerpt");
  if(event.tool==="find_knowledge")return label+" · "+plural(event.count,"match")+" (titles only)";
  if(event.tool==="read_knowledge"&&event.scope==="outline")return label+" · document outline only";
  if(event.tool==="read_knowledge"&&event.scope==="scenes")return label+" · scene metadata only";
  if(event.tool==="search_web"||event.tool==="request_public_search")return label+" · "+plural(event.count,"result");
  if(!event.count)return label+" · no readable content returned";
  return null; // successful page/body reads are described by the source metadata
};

export function retrievalSummary(inference?:NasInference){
  const sources=inference?.sources??[],events=inference?.retrievalEvents??[];
  const current=sources.filter(s=>s.priorTurn!==true);
  const sum=(tool:NasRetrievalEvent["tool"])=>events.filter(e=>e.tool===tool&&e.status==="completed").reduce((n,e)=>n+e.count,0);
  const labels:string[]=[];
  const notion=current.filter(s=>s.kind==="notion");
  const metadataOnly=notion.filter(s=>s.coverage==="outline only"||s.coverage==="linked scene metadata").length;
  const complete=notion.filter(s=>s.coverage==="complete cached page"||s.coverage?.startsWith("complete approved manuscript (")).length;
  const partial=notion.length-metadataOnly-complete;
  if(notion.length)labels.push("Notion · "+[complete?plural(complete,"complete read"):"",partial?plural(partial,"partial/other read"):"",metadataOnly?"metadata only":""].filter(Boolean).join(", "));
  const notes=sum("read_dungeon"),excerpts=sum("search_dungeon");
  if(notes||excerpts)labels.push("Dungeon · "+[notes?plural(notes,"note"):"",excerpts?plural(excerpts,"excerpt"):""].filter(Boolean).join(", "));
  const pages=current.filter(s=>s.kind==="page"||s.kind==="cached-web").length,previews=current.filter(s=>s.kind==="preview").length;
  if(pages||previews)labels.push("Web · "+[pages?plural(pages,"page excerpt"):"",previews?plural(previews,"preview"):""].filter(Boolean).join(", "));
  if(!notion.length&&events.some(e=>e.status==="completed"&&(e.tool==="find_knowledge"||e.tool==="read_knowledge"&&["outline","scenes"].includes(e.scope??""))))labels.push("Knowledge lookup only");
  if(sources.some(s=>s.priorTurn===true))labels.push("Earlier web evidence");
  if(!labels.length&&events.length)labels.push("No source content retrieved");
  return {labels, sources, details:events.map(eventDescription).filter((value):value is string=>!!value)};
}
