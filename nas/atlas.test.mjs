import test from "node:test";
import assert from "node:assert/strict";
import {createWorkshopTasks} from "./workshop-tasks.mjs";
test("Atlas note lookup is limited to indexed notes",async()=>{
const sha="a".repeat(40), body="# Example\n\nPrivate body";
const view=createWorkshopTasks({repository:"example/private",token:"fake",fetchImpl:async url=>new Response(JSON.stringify(url.includes("/git/trees/")?{sha:"tree",truncated:false,tree:[{type:"blob",mode:"100644",path:"inbox/example.md",sha,size:body.length}]}:{encoding:"base64",content:Buffer.from(body).toString("base64")}))});
const result=await view();assert.equal(result.status,"ready");assert.equal(result.snapshot.ideas.length,1);assert.equal(await view.note("inbox/example.md"),body);assert.equal(await view.note("../secret"),null);assert.equal(await createWorkshopTasks().note("inbox/example.md"),null);
});
