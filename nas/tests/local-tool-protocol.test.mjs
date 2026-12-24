import test from "node:test";
import assert from "node:assert/strict";
import {companionTurn} from "../companion-agent.mjs";
import {recoverLocalKnowledgeCall} from "../local-tool-protocol.mjs";

const call=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
const frame=(name,args)=>"<tool_call>\n<function="+name+">\n"+Object.entries(args).map(([k,v])=>"<parameter="+k+">\n"+v+"\n</parameter>").join("\n")+"\n</function>\n</tool_call>";
const raw=(name,args)=>({content:frame(name,args),toolCalls:[]});
const config={provider:"custom",localInference:true,model:"test",contextWindow:32768};
const document={id:"00000000-0000-4000-8000-000000000001",kind:"notion",title:"Manual",readScopes:["full","outline","ordered"]};
function fixture(requestModel,options={}){
  const events=[],reads=[],calls=[];
  const args={store:{},conversationId:"test",question:"Read the manual.",history:[{role:"user",content:"Read the manual."}],rawHistory:[],memory:{text:"",ids:[],auditLines:[]},profile:{systemPrompt:"Test companion",personality:{}},selected:config,mode:"off",foundation:{guardian:"Test",keeper:"Test"},knowledge:{
    candidates:()=>[document],
    load:async (p,scope,q,provider,cloud,opts)=>{reads.push({p,scope,opts});return {...p,content:"Synthetic manual text.",coverage:"complete cached page"};}
  },trace:{measure:async(_,fn)=>fn(),model(){},usage(){},firstText(){},resetFirstText(){}},activity:e=>events.push(e),onDelta(){},reserve(){},canRequest:()=>true,requestModel:async a=>{calls.push(a.agentToolChoice);return requestModel(a,calls.length);},...options};
  return {run:()=>companionTurn(args),events,reads,calls};
}

test("local tool protocol corrects unknown ID and scope and executes only a returned reference",async()=>{
  let reference;
  const f=fixture(async(a,n)=>{
    if(n===1)return call("find_knowledge",{query:"manual"},"search");
    if(n===2){const d=JSON.parse(a.history.at(-1).content).documents[0];reference=d.reference;assert.ok(reference);return call("read_knowledge",{id:"unknown",scope:"full"},"bad-id");}
    if(n===3){assert.equal(JSON.parse(a.history.at(-1).content).code,"knowledge-unknown-id");return call("read_knowledge",{id:reference,scope:"all"},"bad-scope");}
    if(n===4){assert.equal(JSON.parse(a.history.at(-1).content).code,"knowledge-invalid-scope");assert.equal(a.agentToolChoice,"auto");return raw("read_knowledge",{id:reference,scope:"full"});}
    assert.match(a.history.at(-1).content,/Synthetic manual text/);
    return {content:"I read the manual.",toolCalls:[]};
  });
  const result=await f.run();
  assert.equal(result.answer,"I read the manual.");
  assert.equal(f.reads.length,1);
  assert.equal(f.reads[0].p.id,document.id);
  assert.equal(result.researched.sources[0].id,document.id);
  assert.ok(f.events.some(e=>e.title==="Local tool protocol recovered"));
  assert.equal(f.calls.length,5);
});

test("repeated search retains reference and gives a corrective tool turn before final prose",async()=>{
  let reference;
  const f=fixture(async(a,n)=>{
    if(n===1)return raw("find_knowledge",{query:"manual"});
    if(n===2){reference=JSON.parse(a.history.at(-1).content).documents[0].reference;return call("find_knowledge",{query:"specific manual"},"search2");}
    if(n===3){assert.equal(reference,JSON.parse(a.history.at(-1).content).documents[0].reference);return call("read_knowledge",{id:"wrong",scope:"full"},"bad");}
    if(n===4)return raw("read_knowledge",{id:reference,scope:"ordered",startSection:1,endSection:2,offset:0});
    return {content:"Read the selected sections.",toolCalls:[]};
  });
  await f.run();
  assert.equal(f.reads.length,1);
  assert.equal(f.reads[0].opts.startSection,1);
  assert.equal(f.reads[0].opts.endSection,2);
  assert.equal(f.reads[0].opts.offset,0);
});

test("forced prose cannot execute either serialized or structured tools",async()=>{
  for(const final of [raw("read_knowledge",{id:document.id,scope:"full"}),call("read_knowledge",{id:document.id,scope:"full"},"late")]){
    const f=fixture(async(a,n)=>{
      if(n===1)return call("find_knowledge",{query:"manual"},"search");
      if(n<=3)return call("read_knowledge",{id:document.id,scope:"full"},"read"+n);
      if(n===4){assert.equal(a.agentToolChoice,"none");return final;}
      assert.equal(a.agentTools,undefined);
      return "I can answer from what I read.";
    });
    assert.equal((await f.run()).answer,"I can answer from what I read.");
    assert.equal(f.reads.length,2);
    assert.equal(f.calls.length,5);
  }
});

test("protocol recovery rejects disabled, unoffered, malformed, mixed and write calls",()=>{
  const tools=[{function:{name:"read_knowledge",parameters:{properties:{id:{type:"string"},scope:{type:"string"},offset:{type:"integer"}},required:["id","scope"]}}}];
  const options={allowTools:true,id:"recovered"};
  const good=frame("read_knowledge",{id:"doc-1",scope:"full"});
  assert.deepEqual(JSON.parse(recoverLocalKnowledgeCall(good,tools,options).function.arguments),{id:"doc-1",scope:"full"});
  for(const value of ["Before "+good,good+" after",good+good,good.slice(0,-2),frame("propose_dungeon_notes",{id:"doc-1",scope:"full"}),frame("read_knowledge",{id:"doc-1"}),frame("read_knowledge",{id:"doc-1",scope:"full",extra:"x"}),frame("read_knowledge",{id:"doc-1",scope:"full",offset:"1e3"}),good.replace("</function>","<parameter=id>other</parameter></function>")])
    assert.equal(recoverLocalKnowledgeCall(value,tools,options),null);
  assert.equal(recoverLocalKnowledgeCall(good,[],options),null);
  assert.equal(recoverLocalKnowledgeCall(good,tools,{...options,allowTools:false}),null);
  assert.equal(recoverLocalKnowledgeCall(good,tools,{...options,truncated:true}),null);
});
