// Some local OpenAI-compatible adapters leave complete Qwen function frames
// in message.content rather than populating message.tool_calls. Interpret only
// whole, unambiguous read-only knowledge frames, never snippets of prose.
const readOnly = new Set(["find_knowledge", "read_knowledge"]);

export function recoverLocalKnowledgeCall(content, tools, {allowTools, truncated, id} = {}) {
  if (!allowTools || truncated || typeof content !== "string" || content.length > 8192) return null;
  const frame = content.trim().match(/^<tool_call>\s*<function=([a-z_]+)>\s*([\s\S]*?)\s*<\/function>\s*<\/tool_call>$/);
  if (!frame || !readOnly.has(frame[1])) return null;
  const schema = tools.find(t => t.function.name === frame[1])?.function.parameters;
  if (!schema) return null;
  const args = Object.create(null);
  let remaining = frame[2].trim();
  while (remaining) {
    const param = remaining.match(/^<parameter=([A-Za-z][A-Za-z0-9_]*)>\s*([^<>]*?)\s*<\/parameter>\s*/);
    if (!param || !Object.hasOwn(schema.properties, param[1]) || Object.hasOwn(args, param[1])) return null;
    const type = schema.properties[param[1]].type;
    if (type === "string") args[param[1]] = param[2];
    else if (type === "integer" && /^\d+$/.test(param[2]) && Number.isSafeInteger(Number(param[2]))) args[param[1]] = Number(param[2]);
    else return null;
    remaining = remaining.slice(param[0].length);
  }
  if (schema.required.some(key => !Object.hasOwn(args,key))) return null;
  return {id, type:"function", function:{name:frame[1], arguments:JSON.stringify(args)}};
}
