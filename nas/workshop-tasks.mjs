import {createHmac} from "node:crypto";

export const workshopToken = key => createHmac("sha256", key).update("mikan-workshop-tasks-v1").digest("hex");

const POLL_MS = 50_000;
const MAX_NOTE_BYTES = 32_768;
const MAX_FILES = 400;
const MAX_SNAPSHOT_BYTES = 384 * 1024;
const statuses = new Set(["open", "in-progress", "done"]);
const slugLabel = name => name.replace(/[-_]+/g, " ").replace(/\b\p{L}/gu, letter => letter.toUpperCase());
const heading = markdown => /^# +(.+?)\s*$/m.exec(markdown)?.[1].trim().slice(0, 160);

function parseTask(markdown) {
  // Metadata belongs to the short header, before the first body paragraph.
  const [first, second = ""] = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim().split(/\n[ \t]*\n/);
  const title = heading(first);
  const metadata = first.includes("\n") ? first : second;
  const status = /^Status:[ \t]*(\S+)[ \t]*$/im.exec(metadata)?.[1].toLowerCase();
  if (!title || !statuses.has(status)) return null;
  const date = /^Due:[ \t]*(\d{4}-\d{2}-\d{2})[ \t]*$/im.exec(metadata)?.[1];
  const parsed = date ? new Date(date + "T00:00:00Z") : null;
  const due = parsed && Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date ? date : null;
  return {title, status, due};
}

export function createWorkshopTasks({repository = "", branch = "main", token = "", fetchImpl = fetch, now = Date.now} = {}) {
  const configured = /^[a-z0-9][a-z0-9-]*\/[a-z0-9_][a-z0-9_.-]*$/i.test(repository) && Boolean(branch && token);
  const api = "https://api.github.com/repos/" + repository;
  const headers = {Authorization: "Bearer " + token, Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"};
  let notes = new Map();
  let snapshot = null, treeSha = null, etag = null, noteCache = new Map();
  let nextCheck = 0, pending = null, status = configured ? "ready" : "disabled";

  async function refresh() {
    const signal = AbortSignal.timeout(10_000);
    const response = await fetchImpl(api + "/git/trees/" + encodeURIComponent(branch) + "?recursive=1", {
      headers: etag ? {...headers, "If-None-Match": etag} : headers, redirect: "error", signal,
    });
    if (response.status === 304 && snapshot) return;
    if (!response.ok) throw Error("Tree unavailable");
    const tree = await response.json();
    if (tree.truncated !== false || !Array.isArray(tree.tree) || typeof tree.sha !== "string") {
      throw Error("Incomplete tree");
    }
    if (snapshot && tree.sha === treeSha) {
      etag = response.headers.get("etag");
      return;
    }

    const projects = new Map();
    const tasks = [], ideas = [];
    const files = tree.tree.filter(file => file.type === "blob" && /^(100644|100755)$/.test(file.mode)
      && /^(?:inbox|projects\/[^/]+\/[^/]+)\/.+\.md$/i.test(file.path) && !/^inbox\/(?:.*\/)?README\.md$/i.test(file.path));
    if (files.length > MAX_FILES) throw Error("Workshop file limit exceeded");
    const nextCache = new Map(), nextNotes = new Map();
    async function readNote(file) {
      if (file.size > MAX_NOTE_BYTES) return null;
      if (!nextCache.has(file.sha)) {
        const value = noteCache.get(file.sha) ?? (async () => {
          if (!/^[a-f0-9]{40}$/.test(file.sha)) throw Error("Invalid blob ID");
          const blob = await fetchImpl(api + "/git/blobs/" + file.sha, {headers, redirect: "error", signal});
          if (!blob.ok) throw Error("Blob unavailable");
          const data = await blob.json();
          if (data.encoding !== "base64" || typeof data.content !== "string") throw Error("Invalid blob");
          const bytes = Buffer.from(data.content, "base64");
          if (bytes.length > MAX_NOTE_BYTES) throw Error("Workshop file limit exceeded");
          return bytes.toString("utf8");
        })();
        nextCache.set(file.sha, value);
      }
      return nextCache.get(file.sha);
    }
    const projectIds = new Set(files.filter(file => /\/README\.md$/i.test(file.path))
      .map(file => file.path.slice(0, file.path.lastIndexOf("/"))));
    function nearestProject(path) {
      let parent = path.slice(0, path.lastIndexOf("/"));
      while (parent.includes("/")) {
        if (projectIds.has(parent)) return parent;
        parent = parent.slice(0, parent.lastIndexOf("/"));
      }
      return "";
    }
    // Bound concurrent GitHub reads and reuse unchanged blobs on the next sync.
    for (let i = 0; i < files.length; i += 8) {
      await Promise.all(files.slice(i, i + 8).map(async file => {
        const parts = file.path.split("/");
        const markdown = await readNote(file);
        if (markdown === null) return;
        const url = "https://github.com/" + repository + "/blob/" + encodeURIComponent(branch)
          + "/" + parts.map(encodeURIComponent).join("/");
        if (/^readme\.md$/i.test(parts[parts.length - 1])) {
          const id = file.path.slice(0, file.path.lastIndexOf("/"));
          projects.set(id, {id, parent: nearestProject(id), category: parts[1],
            name: heading(markdown) || slugLabel(parts[parts.length - 2]), url});
        } else {
          const project = parts[0] === "inbox" ? "inbox" : nearestProject(file.path);
          if (!project) return;
          const entry = {id: file.path, project, url};
          if (/\.task\.md$/i.test(file.path)) {
            const task = parseTask(markdown);
            if (task) { tasks.push({...task, ...entry}); nextNotes.set(file.path, markdown); }
          } else {
            const title = heading(markdown) || slugLabel(parts.at(-1).slice(0, -3)).slice(0, 160);
            ideas.push({...entry, title}); nextNotes.set(file.path, markdown);
          }
        }
      }));
    }
    projects.set("inbox", {id: "inbox", category: "", name: "Inbox",
      url: "https://github.com/" + repository + "/tree/" + encodeURIComponent(branch) + "/inbox"});
    const nextSnapshot = {
      categories: [...new Set([...projects.values()].map(project => project.category).filter(Boolean))].sort()
        .map(id => ({id, name: slugLabel(id)})),
      projects: [...projects.values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
      tasks: tasks.sort((a, b) => Number(a.status === "done") - Number(b.status === "done") ||
        (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.title.localeCompare(b.title) || a.id.localeCompare(b.id)),
      ideas: ideas.sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id)),
      lastSyncedAt: now(),
    };
    if (Buffer.byteLength(JSON.stringify(nextSnapshot)) > MAX_SNAPSHOT_BYTES) throw Error("Workshop snapshot too large");
    snapshot = nextSnapshot;
    notes = nextNotes;
    treeSha = tree.sha;
    etag = response.headers.get("etag");
    noteCache = nextCache;
  }

  async function view() {
    if (configured && !pending && now() >= nextCheck) {
      nextCheck = now() + POLL_MS;
      pending = refresh().then(() => {
        snapshot = {...snapshot, lastSyncedAt: now()};
        status = "ready";
      }).catch(() => { status = "unavailable"; }).finally(() => { pending = null; });
    }
    await pending;
    return {schema: 1, status, snapshot};
  }
  view.note = async id => { await view(); return notes.get(id) ?? null; };
  return view;
}
