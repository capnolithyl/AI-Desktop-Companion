import test from "node:test";
import assert from "node:assert/strict";
import {companionTurn} from "../companion-agent.mjs";
import {turnTrace} from "../turn.mjs";
import {openStore} from "../storage.mjs";

test("native Notion retrieval retains latest mixed-intent turn and a stable persona prefix without extra calls",async()=>{
  const store=openStore(":memory:");
  try{
    const c=store.newConversation(),question="You sound like a very grumpy librarian today, haha. Please read the next document.";
    const initial=[{role:"user",content:question}],systems=[];
    let modelCalls=0,reads=0;
    const call=(name,args,id)=>({content:"",toolCalls:[{id,type:"function",function:{name,arguments:JSON.stringify(args)}}]});
    const profile=store.getProfile();
    profile.communication={...profile.communication,addressMode:"neutral"};
    const result=await companionTurn({store,conversationId:c.id,question,history:initial,rawHistory:[],memory:{text:"",ids:[],auditLines:[]},profile,
      selected:{provider:"custom",localInference:true,model:"test",contextWindow:32768},mode:"off",foundation:{guardian:"Synthetic character foundation",keeper:"Synthetic owner reference"},
      knowledge:{candidates:()=>[{id:"doc1",kind:"notion",title:"Manual",readScopes:["full"]}],load:async()=>{
        reads++;return {id:"doc1",kind:"notion",title:"Manual",content:"Reference material. ".repeat(800),coverage:"complete cached page"};
      }},trace:turnTrace("off"),activity:()=>{},onDelta:()=>{},reserve:()=>{},canRequest:()=>true,
      requestModel:async args=>{
        systems.push(args.system);assert.equal(args.history[0].content,question);
        assert.match(args.system,/Avoid addressing the user by their first name or using unsolicited nicknames/);
        assert.match(args.system,/Synthetic character foundation/);
        if(++modelCalls===1)return call("find_knowledge",{query:"Manual"},"find");
        if(modelCalls===2)return call("read_knowledge",{id:"doc1",scope:"full"},"read");
        const receipt=JSON.parse(args.history.at(-1).content);
        assert.equal(receipt.document.content,"Reference material. ".repeat(800));
        assert.match(receipt.hostConversationReminder,/entire latest message/);
        assert.match(receipt.hostConversationReminder,/relevant jokes, teasing, reactions or asides/);
        assert.match(receipt.hostConversationReminder,/chosen communication style and address mode/);
        assert.match(receipt.hostConversationReminder,/Never force jokes, nicknames or agreement/);
        assert.match(receipt.hostConversationReminder,/invent evidence/);
        return {content:"Synthetic response.",toolCalls:[]};
      }});
    assert.equal(modelCalls,3);assert.equal(reads,1);
    assert.ok(systems.every(s=>s===systems[0]));
    assert.deepEqual(result.researched.retrievalEvents,[{tool:"find_knowledge",count:1,status:"completed"},{tool:"read_knowledge",count:1,status:"completed",scope:"full"}]);
    assert.equal(result.researched.sources[0].coverage,"complete cached page");
    assert.doesNotMatch(JSON.stringify(result.researched.retrievalEvents),/hostConversationReminder|grumpy librarian/);
  }finally{store.db.close();}
});
