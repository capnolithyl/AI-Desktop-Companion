// Explicit non-secret fields only. Never serialize the provider configuration.
const labels={arli:"Arli AI",nvidia:"NVIDIA",openrouter:"OpenRouter",gemini:"Google Gemini",groq:"Groq",cerebras:"Cerebras",custom:"Custom endpoint"};
const safeId=value=>typeof value==="string"&&/^[\w./:-]{1,160}$/.test(value)?value:"unknown";
export function runtimeAwareness({selected,mode,tools=[],foundation=false,dungeonKind="none",memoryBackend="unknown",memoryMode="unknown",legacy=false}={}){
  const provider=safeId(selected?.provider);
  const model=typeof selected?.key==="string"&&selected.key&&String(selected.model).includes(selected.key)?"unknown":safeId(selected?.model);
  const names=tools.filter(n=>["read_pc_health","recall_memory","search_dungeon","read_dungeon","propose_dungeon_notes","find_knowledge","read_knowledge","search_web","read_webpage","request_public_search"].includes(n));
  return [
    "CURRENT RUNTIME (host-supplied facts for THIS turn; supersedes historical architecture notes and earlier model/provider claims):",
    "Application: Mikan NAS, running in Docker on Beholder (Synology NAS); not the Windows desktop application.",
    "Inference provider: "+(selected?.localInference?(selected.localEngine==="radiance"?"Local Radiance on the desktop":"Local Strata on the desktop"):labels[provider]??provider)+" ("+provider+"). Requested model ID: "+model+". This is the configured model for this turn, not independent verification of the upstream model identity.",
    "The application reads the active selection again each new turn, even within the same conversation. Do not search memory or the web for your current provider or model. The named provider is the inference service.",
    memoryMode==="obsidian"?"Obsidian only. Use Foundations, this conversation and approved original Markdown notes. Long-term conversational recall and automatic learning are paused.":
    "Configured memory engine: "+(["hindsight","sqlite"].includes(memoryMode)?memoryMode:"unknown")+"; Hindsight backend: "+(["local","legacy"].includes(memoryBackend)?memoryBackend:"unknown")+". Configuration alone does not establish recall was used.",
    "Private Guardian/Keeper Foundations: "+(foundation?"loaded this turn":"not loaded this turn")+". Dungeon: Obsidian reference knowledge, separate from conversational memory. Available access: "+(dungeonKind==="whole"?"complete approved Markdown files (selection/budget limits apply)":dungeonKind==="indexed"?"indexed excerpts only":"not available")+".",
    "Public web research: "+(mode==="off"?(names.includes("request_public_search")?"ordinary tools disabled; one owner-approved search proposal available":"disabled"):legacy?"host-managed "+mode:mode)+". "+(legacy?"This answer uses host-supplied research or knowledge, if provided. No direct tools.":"Tools offered for this turn: "+(names.join(", ")||"none")+".")+" A listed tool is not evidence that an action occurred or succeeded.",
    "No desktop screen access, arbitrary filesystem access, or direct external account actions. Answer runtime questions from these facts; mention them only when relevant. Do not repeat capability disclaimers in ordinary conversation."
  ].join("\n");
}
