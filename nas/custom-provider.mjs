// Only the authenticated owner can configure this endpoint. Never derive it
// from a chat message, model tool call, webpage, or discovered model ID.
export function customBaseUrl(value){
  const invalid=()=>Object.assign(Error("Enter a trusted HTTPS API base URL, without credentials, query, fragment, or /chat/completions."),{status:400});
  if(typeof value!=="string"||value.length>300||!/^https:\/\//i.test(value)||/[\\\s%]/.test(value))throw invalid();
  let u;try{u=new URL(value);}catch{throw invalid();}
  const host=u.hostname.toLowerCase().replace(/\.$/,"");
  // Cloud API only: do not accept IP literals, single-label or local names.
  if(u.protocol!=="https:"||u.username||u.password||u.search||u.hash||!host.includes(".")||/^[\d.]+$/.test(host)||host.startsWith("[")||/\.(localhost|local|internal|lan|home|test|invalid)$/.test(host)||!/^\/[\w./~-]*$/.test(u.pathname))throw invalid();
  const path=u.pathname.replace(/\/+$/,"");
  if(/\/(chat\/completions|models)$/.test(path))throw invalid();
  return u.origin+path;
}
