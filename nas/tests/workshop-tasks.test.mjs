import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {test} from "node:test";
import {createWorkshopTasks, workshopToken} from "../workshop-tasks.mjs";

const project = "projects/mikan/launcher";
const taskPath = project + "/try layout.task.md";
const readme = "# Mikan Launcher\n\n- [ ] This is a README checklist.";
const task = "# Try layout\r\n\r\nStatus: in-progress\r\nDue: 2027-02-28\r\n";
function fixture() {
  let time = 1000, revision = 0, failed = false, truncated = false;
  let files;
  const requests = [];
  const blobs = new Map();
  function set(entries) {
    revision++;
    files = entries.map(([path, markdown, mode = "100644"]) => {
      const sha = createHash("sha1").update(markdown).digest("hex");
      blobs.set(sha, markdown);
      return {path, sha, mode, type: "blob", size: Buffer.byteLength(markdown)};
    });
  }
  const fetchImpl = async (url, options) => {
    assert.equal(new URL(url).origin, "https://api.github.com");
    assert.equal(options.headers.Authorization, "Bearer test");
    assert.equal(options.redirect, "error");
    requests.push(url);
    const etag = '"' + revision + '"';
    if (url.includes("/git/trees/")) {
      if (failed) return new Response(null, {status: 503});
      if (etag === options.headers["If-None-Match"]) return new Response(null, {status: 304});
      return Response.json({sha: String(revision), truncated, tree: files}, {headers: {etag}});
    }
    const value = blobs.get(url.split("/").pop());
    return Response.json({encoding: "base64", content: Buffer.from(value).toString("base64")});
  };
  return {view: createWorkshopTasks({repository: "owner/ideas", token: "test", fetchImpl, now: () => time}),
    set, requests, advance: () => { time += 60_000; }, fail: () => { failed = true; },
    truncate: () => { truncated = true; }};
}

test("Workshop keeps explicit tasks and ordinary idea notes in separate lists", async () => {
  const repo = fixture();
  repo.set([[project + "/README.md", readme], [taskPath, task], [project + "/idea.md", task],
    [project + "/broken.task.md", "# Broken\n\nStatus: maybe"],
    ["inbox/README.md", "# Inbox instructions"],
    ["inbox/new-idea.md", "One sentence captured in a hurry."],
    ["README.md", "# Repository home"], ["DASHBOARD.md", "# Dashboard"],
    ["projects/mikan/missing/orphan.task.md", task], ["inbox/symlink.task.md", task, "120000"],
    ["inbox/reminder.task.md", "# Other\nStatus: done\nDue: 2027-02-30"]]);
  const {status, snapshot} = await repo.view();
  assert.equal(status, "ready");
  assert.deepEqual(snapshot.categories, [{id: "mikan", name: "Mikan"}]);
  assert.deepEqual(snapshot.projects.map(item => item.name), ["Inbox", "Mikan Launcher"]);
  assert.deepEqual(snapshot.tasks.map(item => [item.title, item.status, item.due]),
    [["Try layout", "in-progress", "2027-02-28"], ["Other", "done", null]]);
  assert.match(snapshot.tasks[0].url, /try%20layout\.task\.md$/);
  assert.deepEqual(snapshot.ideas.map(item => [item.title, item.project]),
    [["New Idea", "inbox"], ["Try layout", project]]);
  assert.match(snapshot.ideas[1].url, /idea\.md$/);
});

test("Workshop maps tasks to the closest project README and keeps nesting", async () => {
  const repo = fixture();
  const nested = project + "/nested";
  repo.set([[project + "/README.md", readme], [nested + "/README.md", "# Nested"],
    [nested + "/desk/task.task.md", task], [nested + "/room mockup.md", "# Room mockup"]]);
  const {snapshot} = await repo.view();
  assert.equal(snapshot.projects.find(item => item.id === nested).parent, project);
  assert.equal(snapshot.tasks[0].project, nested);
  assert.equal(snapshot.ideas[0].project, nested);
  assert.match(snapshot.ideas[0].url, /room%20mockup\.md$/);
});

test("Workshop coalesces clients, reuses blobs, replaces moved tasks and preserves stale data on failure", async () => {
  const repo = fixture();
  repo.set([[project + "/README.md", readme], [taskPath, task]]);
  const [first, concurrent] = await Promise.all([repo.view(), repo.view()]);
  assert.deepEqual(first, concurrent);
  assert.equal(repo.requests.length, 3);
  assert.deepEqual(await repo.view(), first);
  assert.equal(repo.requests.length, 3);
  repo.advance();
  const unchanged = await repo.view();
  assert.equal(repo.requests.length, 4);
  assert.ok(unchanged.snapshot.lastSyncedAt > first.snapshot.lastSyncedAt);
  repo.set([[project + "/README.md", readme], ["inbox/moved.task.md", task]]);
  repo.advance();
  const moved = await repo.view();
  assert.equal(repo.requests.length, 5);
  assert.deepEqual(moved.snapshot.tasks.map(item => item.project), ["inbox"]);
  repo.set([[project + "/README.md", readme]]);
  repo.advance();
  const deleted = await repo.view();
  assert.deepEqual(deleted.snapshot.tasks, []);
  repo.set([]);
  repo.truncate();
  repo.advance();
  assert.deepEqual(await repo.view(), {...deleted, status: "unavailable"});
  repo.fail();
  repo.advance();
  assert.deepEqual(await repo.view(), {...deleted, status: "unavailable"});
});

test("promoting an idea or moving it refreshes both lists together", async () => {
  const repo = fixture();
  const before = project + "/layout.md";
  repo.set([[project + "/README.md", readme], [before, task]]);
  assert.deepEqual((await repo.view()).snapshot.ideas.map(idea => idea.id), [before]);
  repo.advance();
  repo.set([[project + "/README.md", readme], [taskPath, task]]);
  const {snapshot} = await repo.view();
  assert.deepEqual(snapshot.ideas, []);
  assert.deepEqual(snapshot.tasks.map(item => item.id), [taskPath]);
  repo.advance();
  repo.set([["inbox/layout.md", task]]);
  const moved = await repo.view();
  assert.deepEqual(moved.snapshot.tasks, []);
  assert.deepEqual(moved.snapshot.ideas.map(idea => idea.project), ["inbox"]);
});

test("Workshop is disabled without configuration and the credential is separately scoped", async () => {
  const view = createWorkshopTasks({fetchImpl: () => assert.fail("unexpected request")});
  assert.deepEqual(await view(), {schema: 1, status: "disabled", snapshot: null});
  assert.equal(workshopToken("example-owner-key"), "5a6d0c7a19d398dd90bfc6a5c42210e802d027035108e7a8a11b6ee7ac6741e8");
});
