export type Scenario={name:string;turns:string[]};
export const starters:Scenario[]=[
  {name:"Personal recall",turns:["What's my favorite food?"]},
  {name:"Dungeon",turns:["What is Bugbear and where does it run?"]},
  {name:"Hardware follow-up",turns:["What graphics card do I have?","How much VRAM does it have?"]},
  {name:"Correction",turns:["Let's call the new playlist Ember.","Actually, change the name to Cinder.","What name did we settle on?"]},
  {name:"Memory capture",turns:["Please remember that my favorite food is Schnitzel."]},
  {name:"Note proposal",turns:["Please draft a Dungeon note about how I use Beholder."]},
  {name:"Web research",turns:["Look up the latest Strata release and link to its release notes."]},
  {name:"Character",turns:["If you had the afternoon off, what would you do?"]}
];
// This preset runs directly without replacing the owner’s saved prompt library.
export const obsidianBaseline:Scenario[]=[
  {name:"Conversation control",turns:["I finally finished work. I could really use a quiet evening."]},
  {name:"Foundation control",turns:["How should you address me when we chat?"]},
  {name:"Hardware follow-up",turns:["What graphics card do I have?","How much VRAM does it have?"]},
  {name:"Hardware paraphrase",turns:["What GPU do I have?"]},
  {name:"Indirect hardware",turns:["What would limit me if I tried a larger local model on my desktop?"]},
  {name:"Personal recall",turns:["What's my favorite food?"]},
  {name:"Infrastructure",turns:["What is Bugbear and where does it run?"]},
  {name:"Project continuity",turns:["What is Operation Phylactery?","What recovery steps have we actually verified?"]},
  {name:"Dependencies",turns:["If I shut down my desktop, which parts of Mikan would still work, and what would stop?"]},
  {name:"Missing evidence",turns:["What was the exact purchase price of my current graphics card, down to the cent?"]},
];
export function pack(tests:Scenario[]){return {version:2,tests};}
export function parsePack(text:string):Scenario[]{
  const data=JSON.parse(text);
  if(data?.version!==2||!Array.isArray(data.tests))throw Error("Expected a version 2 prompt library with a tests array.");
  const names=new Set<string>();
  return data.tests.map((test:unknown,index:number)=>{
    const {name,turns}=(test??{}) as Partial<Scenario>;
    if(typeof name!=="string"||!name.trim()||names.has(name.trim()))
      throw Error("Test "+(index+1)+" needs a unique name.");
    names.add(name.trim());
    if(!Array.isArray(turns)||!turns.length||turns.some(t=>typeof t!=="string"||!t.trim()||t.trim().length>4000))
      throw Error(name+" needs nonempty prompts of up to 4000 characters each.");
    return {name:name.trim(),turns:turns.map(t=>t.trim())};
  });
}
export type ConversationMode="isolated"|"shared";
export async function runQueue(tests:Scenario[],stopped:()=>boolean,create:()=>Promise<string>,
  send:(id:string,test:Scenario,index:number,last:string|null)=>Promise<string>,conversationMode:ConversationMode="isolated"){
  let id:string|undefined,last:string|null=null;
  for(const test of tests){
    if(stopped())break;
    if(id===undefined||conversationMode==="isolated"){
      id=await create();
      last=null;
    }
    for(let i=0;i<test.turns.length&&!stopped();i++)last=await send(id,test,i,last);
  }
}
