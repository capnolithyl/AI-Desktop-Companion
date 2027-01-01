# Mikan on Beholder

Optional [local Pocket Mikan voice output](VOICE.md) is off by default; PC-hosted CPU TTS uses your authorized voice reference. No microphone or cloud voice.

**Current status (2026-11-24):** NAS migration merged into main. Managed Beholder deployments use the tested registry image; the existing experimental tag remains the compatibility update channel, now published only from main. Do not copy an old source bundle over a managed installation.

Working standalone NAS features: private remote browser access, cloud provider selection, persistent SQLite chat, shared React workspace/Iki, persona and outfit settings, structured memory library, optional memory learning, SearXNG, read-only Notion and cached webpage library, Brain Lab diagnostics, and guarded automatic updates. Research quality is an ongoing separate project.

Remaining parity work: desktop and Android native clients using the central NAS API, local PC inference/advanced semantic memory (Mem0/Qdrant/Ollama), voice, screen capture/vision, full custom rig/runtime settings and additional integrations. Keep the original Windows data and app; this is not a bidirectional database sync. NAS remains cloud-inference-only.

The initial prototype setup below is historical. Existing installations should use the managed updater, not reinstall.

## 1. Gather the files on Windows

Use **main**. For a fresh development checkout:

```powershell
git fetch origin main
git worktree add ..\AI-Desktop-Companion-NAS origin/main
```

Make the following small folder layout on Beholder's file share, e.g. `\\BEHOLDER\docker\mikan-src`:

```
mikan-src/
  nas/                          # copy the whole nas/ directory from PR branch
    Dockerfile
    compose.yaml
    .env.example
    server.mjs
    storage.mjs
    providers.mjs
    public/
    tests/
    data/                       # persistent NAS storage; initially empty
  assets/
    iki/
      mikan-chat-avatar.webp    # from the same branch's assets/iki/
  .dockerignore                 # optional, reduces Docker build context
```

Copying only these paths is sufficient for a NAS Docker build; the entire art-heavy Git repo is **not** required. Synology File Station or a Windows SMB share both work. Keep `nas/data/` outside version control and in regular NAS backups.

## 2. Configure the secrets

SSH into Beholder (DSM Control Panel → Terminal & SNMP → Enable SSH temporarily). Navigate to your shared folder, such as `/volume1/docker/mikan-src/nas` (adjust for your volume/share). Create `.env` from the example:

```sh
cd /volume1/docker/mikan-src/nas
cp .env.example .env
openssl rand -hex 32
```

Paste the generated 64-character token as `MIKAN_REMOTE_KEY` in `.env`. Put your **existing** NVIDIA API key in `NVIDIA_API_KEY`. For NVIDIA, start with `MIKAN_PROVIDER=nvidia` and choose a model your key actually supports; the example model is a **candidate**, not a guarantee of current entitlement or availability. You can instead set `MIKAN_PROVIDER=openrouter` with `MIKAN_MODEL=openrouter/free` plus `OPENROUTER_API_KEY`, or use Gemini with `GEMINI_API_KEY` and an available Gemini model.

Only one provider is used at a time. All provider keys stay in the server environment. No API key is placed in the browser. Do not commit `.env` or expose it in screenshots.

Optional persona: create `nas/data/persona.txt` containing Mikan's desktop system prompt. Without it, the service uses a small built-in Mikan personality, **not** all of the desktop personality settings. This is a good early way to preserve her voice.

## 3. Optional: bring the existing SQLite chat/facts

**Make a backup before doing this.** Locate `mikan-memory.sqlite3` in the Windows Mikan application data directory. Do not guess the exact folder. Either use SQLite's online `.backup` command while the app is running, or fully quit Mikan and its background processes before copying. If raw-copying a stopped database, ensure any pending `-wal` files have been checkpointed, or copy the matching WAL files too. Never copy only a live main DB while Windows is writing to it.

Copy the consistent backup to `nas/data/mikan-memory.sqlite3` **before the first NAS startup**, and retain the original Windows database. The NAS app uses compatible `conversations`, `messages`, `user_memories`, `character_facts` and `interest_items` tables without removing other data. It does **not** migrate Qdrant embeddings, advanced memory, or desktop settings. It does **not** sync subsequent changes made on Windows.

Do not point the Windows app at the NAS SQLite file over SMB and do not have two applications independently writing the same database. We need a central API and one authoritative write path before true cross-device synchronization.

## 4. Launch Docker

Install Synology's **Container Manager** (DSM 7.2+) or the older Docker package as appropriate for the DS916+. The package and Compose command depend on the installed DSM version; check them before starting. From SSH:

```sh
cd /volume1/docker/mikan-src/nas
mkdir -p data
sudo chown -R 1000:1000 data
docker compose up -d --build
docker compose ps
docker compose logs --tail=50 mikan
curl http://127.0.0.1:3847/api/health
```

If your older DSM has `docker-compose` rather than `docker compose`, use that form instead. If `docker` requires elevation, use `sudo docker compose ...`. The UID/GID command gives the unprivileged container user (1000) permission to write SQLite files. Adjust if your Synology folder permissions/ACLs require a different approach.

Expected local health response: `{"ok":true,"service":"mikan-nas"}`. The Docker port is bound to **127.0.0.1 on Beholder**, not to the LAN or public internet. The service will refuse to start until the selected provider key and a long access key are configured.

This setup aims for well under 1 GB of memory under normal usage (the Compose service is capped at 512 MB), but actual performance on the DS916+ remains unmeasured.

## 5. Private phone access with Tailscale

Install/enable Tailscale **on Beholder itself**, join the same tailnet as your phone, then use its SSH CLI to proxy the local service:

```sh
sudo tailscale serve --bg http://127.0.0.1:3847
sudo tailscale serve status
```

If the Synology package does not put `tailscale` on PATH, look for it at `/var/packages/Tailscale/target/bin/tailscale`. Confirm your installed Tailscale version supports the current Serve syntax; do not enable Funnel for this experiment. If prompted, enable tailnet HTTPS.

With Tailscale active on your phone, open the **HTTPS address shown by `tailscale serve status`**, and enter `MIKAN_REMOTE_KEY` in Mikan's login panel. The access key lasts only for the browser tab/session. Hostinger and all your existing subdomains stay untouched.

If Serve is unavailable on the installed Synology package, stop here and verify NAS/Tailscale support rather than exposing TCP port 3847 publicly. You can still test the application from the NAS using the local health endpoint.

## Updating and backing up

From the NAS folder, after copying fresh `nas/` files from a newer approved PR commit:

```sh
docker compose up -d --build
docker compose logs --tail=50 mikan
```

Back up `nas/data/` through your usual NAS backup process. For a consistent SQLite backup while the container is live, use a SQLite online backup tool or stop the container first. Be aware that cloud inference sends relevant chat messages and retrieved memories to the **selected external LLM provider**. They are stored locally but aren't private from the model provider.

## Quick diagnostics

- **No response / error:** check `docker compose logs --tail=80 mikan`, model name, provider quota, and API credentials. Provider failures are deliberately not printed verbatim in the browser.
- **Permission denied opening SQLite:** confirm the data folder is writable by container UID 1000; check DSM ACLs.
- **Browser inaccessible:** verify Tailscale on both devices and `tailscale serve status`; the NAS container intentionally has no LAN-facing port.
- **Old memory not found:** import a consistent SQLite snapshot. Only matching lexical memories are recalled for now; Qdrant is not connected.
- **Before merging:** review security boundary, complete real provider smoke tests, and check Docker build and memory consumption on the actual NAS.

Design principle: Beholder is the independent backend; keep unfinished client integrations separate from the completed hosting milestone.

## Shared React workspace update (phase 1)

The web build now uses the real desktop workspace, CSS, artwork, personality controls, Markdown and Iki renderer. The old preview remains available at `/legacy`. The NAS profile (persona, communication, sliders and bundled avatar settings) persists in the existing SQLite database, not in browser localStorage. The desktop export button is under Personality; export a profile and import it in the NAS Control Center. It does not contain provider keys or memory data. Custom imported rigs and the full desktop settings/runtime are not yet portable.

Build on Windows in the NAS worktree using `npm ci` then `npm run build:nas`. Copy the **contents** of `.nas-deploy` to your existing NAS `docker/mikan` folder using ordinary overwrite/copy (never mirror/delete). The bundle contains neither `.env` nor `data`, so keep the existing ones. Before updating, stop the container and back up the whole data directory. Then run `sudo docker compose up -d --build` from `/volume1/docker/mikan/nas`. No Tailscale changes. Visit the existing URL and hard refresh. The default workspace is the first UI mode ported; Minimal and other control-center pages remain future work.

Do not copy the entire git repo or use `robocopy /MIR` over the live NAS data. If the new UI fails, `/legacy` still works using the same database and profile.

The NAS smoke-test workflow also publishes `mikan-nas-deployment` as a ZIP artifact after the build and packaged-container checks pass. You can extract that instead of running the Windows build yourself. Copy its contents into the existing NAS deployment root without replacing `.env` or `nas/data/`.

### Structured memory library
The NAS now exposes authenticated owner facts, labels, pins, character canon, interests, conversation deletion and existing session notes using desktop-compatible tables. Imports append without overwriting duplicates, and conversions are transactional. Existing FTS archive searches retrieve bounded historical user quotations only. Automatic extraction, review queue, semantic embeddings and destructive bulk replacement are not available in this phase. The deployment bundle includes the shared validators and retrieval modules.

### Automatic learning (opt-in)
Independent NAS switches enable user and character capture. A persisted NAS-only queue makes a separate cloud inference request after each privacy-eligible completed turn, at most one per 15-second tick, serialized with chat. The model receives bounded recent context and relevant existing facts, interests and canon, then decides save, review or skip. No keyword-based semantic prefilter or deterministic preference parser. Code validates exact source evidence, permissions, data types, known target IDs, duplicate keys and approval for replacements. This increases extraction request volume when enabled; quota and latency need live testing. Evidence is a verbatim source quote. Failed jobs require explicit retry. Existing desktop extraction queues are not executed on the NAS. No credentials are stored in jobs. Conservative port, not full desktop extraction parity.

### Deployment identity and memory notifications
The sidebar below the peek cat displays the compiled browser version and Git revision. Click to copy both browser and running backend identities, including a hash of actual backend service files. Use a full build/deployment for matching fingerprints. Authenticated event polling delivers committed memory saves, pending reviews and extraction failure stages to the shared toast style; no-op decisions produce no success toast. Conversation debug copies include recent extraction events. No raw provider errors, keys or raw model responses are exposed.

### Conversation activity
The shared right sidebar reads authenticated per-conversation NAS memory events. Actual supplied recall context, committed saves, suggestions, pending checks, no-op results and failures are shown. Previously recorded extraction outcomes are recovered idempotently if no corresponding event exists. The notification cursor is initialized before chat is enabled, independent of historical activity. Web search events will be connected when NAS research is implemented.

## Automatic Beholder updates (experimental channel)
GitHub Actions publishes the exact smoke-tested Linux amd64 image to `ghcr.io/capnolithyl/mikan-nas:experimental` and an immutable-by-convention `sha-<commit>` tag, only on pushes to main. The registry package is not made public by this workflow. Use a classic PAT with read:packages for private pulls, and do not paste it into chat. The repository workflow uses GITHUB_TOKEN only.

One last normal full deployment is required to install maintenance support and compose.registry.yaml. Preserve .env and data. Copy update-beholder.sh to a root-owned directory outside the application, e.g. /root/mikan-updater/update-beholder.sh; chmod 700. Authenticate Docker as root with docker login ghcr.io -u capnolithyl (enter PAT at password prompt). Run the script --check first, then once without arguments and confirm health. Schedule it in DSM Task Scheduler as root every 5 minutes. It pulls a tested image, defers while chat/extraction/writes are active, sets a write gate, stops the container, snapshots data, starts the candidate under maintenance, verifies image identity/build fingerprint/workspace and SQLite quick_check, then releases the gate. On failed validation it stops candidate, preserves failed data separately, restores snapshot and previous local image, verifies rollback. Retains five snapshots; failed data is kept for inspection. Does not update itself or change Tailscale. Logs and recovery journal are in /volume1/docker/mikan-updater. Current data mount must be /volume1/docker/mikan/nas/data. Do not use docker compose up --build once managed, unless intentionally reverting to manual deployment.

If interrupted, the updater fails closed when a lock, transaction journal or maintenance flag remains. Inspect the journal and actual running container before any manual restoration; do not simply delete the maintenance marker if a migration or backup was interrupted. Use the logged backup and previous image, or restore manually after stopping all writers. No automated recovery is attempted after power loss. Health checks cannot prove all features or live provider availability. Reload the browser after updates to load new assets.

The browser checks the authenticated server build every 30 seconds and on tab visibility changes. A mismatch offers a reload button rather than reloading over unsaved text. A maintenance HTTP 503 preserves the rejected chat draft. For a private registry, authenticate root's Docker client once; the application never receives the registry token. Set the DSM scheduled task to notify on abnormal termination if you want an alert for failed rollbacks or registry failures.

CI also exercises the host updater against disposable local containers and synthetic SQLite data, including a deliberately invalid build manifest, successful rollback and suppression of repeated failed updates. This does not replace a first-run check on the Synology itself.

### Manual update controls (optional host bridge)
The Software Updates page arrives in the normal registry image. Existing scheduled automatic updates remain unchanged until the host bridge is installed. Once the new image is running, copy its reviewed host bridge to the root-owned updater folder using `sudo docker cp nas-mikan-1:/app/nas/update-control-host.sh /root/mikan-updater/update-control-host.sh` and `sudo chmod 700 /root/mikan-updater/update-control-host.sh`. Replace the existing DSM scheduled task command with `sh /root/mikan-updater/update-control-host.sh`; use a one-minute repeat interval if supported (otherwise five minutes). Run the task once to connect the status panel. Do not run both scheduled tasks. The bridge keeps automatic deployment checks at five minutes; manual requests are picked up on the next task run. It accepts only fixed check/install requests via the unprivileged container and calls the original root-owned updater. No Docker socket or host shell is exposed to the app. Status and bounded update history are persisted in the data directory. This is not a self-updating host script; future host changes require explicit installation.

The real-container deployment test also exercises the authenticated request endpoint and host bridge, including a manual check that leaves the running image unchanged followed by an explicit install. Host status is a snapshot of the last scheduler run, not a real-time registry query.

### Current NAS model settings
The managed image supports authenticated Models & providers settings and chat dock switching. Existing .env credentials/model remain defaults; UI key replacements and selections are persisted atomically in a mode-0600 file alongside SQLite, included in private host backups. Keys are write-only and never included in API responses, conversation metadata or debug logs. OpenRouter routes must be free; Gemini project billing/free eligibility is the owner's responsibility. All outbound chat and extraction attempts share persisted conservative NAS limits (NVIDIA 30/min, OpenRouter 15/min and 40/UTC day, Gemini 5/min); other applications using the same key are not counted. No automatic provider fallback or retry. Text-only requests; native tools and image input are not implemented. The history budget is characters, not an exact token window. Actual response model is recorded only when the upstream response supplies it; older conversations retain no invented metadata. No host setup changes for existing managed deployments.

Provider HTTP 429 starts a five-minute persisted provider-specific cooldown across chat and learning; no failed request is automatically retried. Queued learning waits while the local budget is exhausted. All quotas are local conservative safeguards, not a guarantee of provider free-tier availability.

### NAS web research (experimental)
Install a separate SearXNG sidecar using nas/searxng/compose.yaml and settings.yml. Put settings.yml under config/, generate SEARXNG_SECRET in a private .env, and start the sidecar in its own project on the existing nas_default external network. No published port. The managed updater still controls only Mikan. In Control Center > Web research, Test search connection then enable Simple or Strict (off by default). Model-led JSON planning uses recent user messages, not retrieved memory or previous assistant replies, and must generate public-only queries. Simple uses search previews or explicit direct URLs; Strict adds a bounded evidence planning pass and up to three source reads. No semantic regex routing. Actual search/read events and numbered source metadata persist. Page reader pins checked public IPv4 addresses on every redirect; only HTTP(S) default ports and bounded HTML/text, no browser JS or PDFs. HTML extraction is basic. No guarantees of upstream engine access or completeness. Existing Yahoo-only engine config follows desktop baseline; change after real tests. The sidecar requires a one-time setup, not automated through the root updater. UTC time is included in every response prompt. Full desktop strict verification, cache, and Notion are not yet ported.

### NAS timing and Brain Lab
The conversation log and JSON debug export expose server wall-time stages (context, planner calls, SearXNG, webpage reads, answer model), first visible answer text and model call count. They do not isolate network versus reasoning or estimate token counts. Brain Lab uses the shared desktop fixture catalog and raw diagnostic reports with the real NAS executor in a fresh in-memory SQLite store per scenario/repeat. No owner memory, persona, chat, Notion or real memory learning is accessed; only reports and quota accounting are stored on the owner DB. Runs use one configured model at a time, shared provider quotas and conservative desktop cloud pacing; no retries on quota errors. Normal inference and maintenance are blocked during runs. Reports survive browser closure and restarts; interrupted runs are not resumed. Tests relying on unsupported integrations, mocked evidence, prior document context or task-exclusion validation are disabled. Public facts and subjective quality need human review. This is an initial NAS-native Live runner, not full desktop Brain Lab parity (no fast routing, presets, model sweep, capture preview or cross-run score dashboard).

### NAS knowledge library (experimental)

Local agent document navigation: `find_knowledge` returns ranked, paginated candidate metadata. `read_knowledge` supports `outline` (heading numbers, lengths, revision, accessible linked pages; no body read) and `ordered` (inclusive start/end section numbers, original cached text in order). If a selected range exceeds the remaining evidence budget, continue with the same section range, returned revision and nextOffset (Unicode code points). Coverage describes the actual returned range, not the entire document or its children. Old cached pages remain usable; subsequent normal syncs record child-page links transactionally. Mixed approval statuses are not silently treated as a complete approved manuscript; use ordered reading to inspect original sections with their labels, not to infer approval. No cache reset or cloud fallback is required.

Host-pinned local custom inference may set `MIKAN_LOCAL_INFERENCE_CONTEXT_TOKENS` (default 32768; integer 8192–262144) to match the actual serving model's context. The private agent estimates remaining evidence allowance from provider-reported input tokens when available and conservative serialized-byte estimates otherwise; it reserves generation space, bounds whole-note Dungeon results, and caps direct knowledge reads at 60 KB. These are conservative estimates, not exact tokenization or a guarantee that a full document fits. Over-budget content remains explicitly partial or fails with a typed budget error. Ordered navigation can use up to six model calls, still subject to existing request/time limits.

Control Center > Knowledge & Notion: paste the existing internal integration secret (read-only capabilities), select all shared or individual pages, and Sync now. Token is a restricted file beside the database, not DPAPI-encrypted, and included in private host backups. Notion API 2025-09-03 supports paginated page/data source discovery, nested blocks and relations. Sync uses bounded text-only snapshots and atomically replaces desktop-compatible notion_pages/chunks/FTS/relations after successful retrieval; failures retain prior cache. Sync is bounded to 1,000 discovered objects, 30,000 blocks and 16 million text characters. Read-only transient HTTP and transport failures retry up to four times with backoff and Retry-After (up to two minutes per pause); the UI shows retry progress and the final error separately from the last page. Failed syncs can be retried manually from the beginning; no partial cache is published. Imported cache is preserved at startup. Select both chapters and linked scene pages or their shared database. No writes to Notion. No automatic Notion sync. Explicit cloud consent is separate and off by default. The local-reference planner receives candidate titles/recent user messages; selected source text goes to the chosen cloud provider only when permitted. This is not local inference. Local reference requests do not run public searches; public queries still use the separate existing model-led web planner. Shared desktop manuscript reader validates approved prose and linked scenes, refuses over-budget complete reads rather than silently truncating. Explicit chapter selection, ordinal matching, load receipts, missing-chapter handling, original prose reading and grounded reply validation reuse the desktop Notion modules. The model planner remains for general cached references. Recent source metadata survives unsuccessful turns. Grounded reviews exclude prior assistant replies and personal memory; one quota-checked corrective generation is allowed on an audit failure. Drafts remain buffered. Missing linked scenes may be read through the existing read-only Notion API; this does not replace the synced library. NVIDIA uses the desktop direct reading profile. The NAS has no local Ollama summarizer, so over-budget chapters still fail explicitly rather than silently invoking a cloud summarizer. The heuristic audit is not semantic verification. The original desktop Notion regression suites run alongside NAS integration tests. Memory recall now uses the desktop deterministic selector and original FTS5 fact index schema; saved session notes are retrieved using the shared context budget. Optional session generation is off by default and requires separate cloud consent in Memory suggestions; the shared desktop evidence-checked merge and bounded SQL watermark prevent fabricated quotes and repeated summarization. The Rust native research validator compiles the original source-record, cloud-evidence, attribution, quantity and recommendation-gate modules in a headless build stage; no additional running service. Strict public research uses an isolated source-evidence tool contract (no persona or unrelated personal context), explicit output-token budgets, safe finish-reason/usage diagnostics and at most one quota-aware repair for malformed or exhausted output. Ordinary chat bypasses unrelated private library candidates; historical session retrieval uses whole-word matching and relevant lines only. Follow-up searches reserve source slots for new evidence. Live provider compatibility remains subject to testing. Native validation does not port the entire desktop native provider/tool orchestration. Qdrant and local Ollama reranking remain optional host-dependent functionality, not silently substituted with cloud calls. NAS chat and Brain Lab also use the shared desktop instruction composer, personal-grounding rules, conversation anchors and America/Detroit runtime clock; host-specific capability text remains explicit. Strict public research buffers its answer for the same deterministic desktop evidence review against the supplied excerpts, with source-headline fallback. Simple mode continues streaming. This does not port the native Rust claim extraction, recommendation constraint verification or full research orchestration. Manuscript turns do not mark excluded personal memories as recalled. Source dates/coverage persist, knowledge-assisted conversations skip automatic personal memory learning while reference sources remain in recent history. Existing chat text and backups are not erased when removing cached pages. Public page cache is capped at 200 excerpts, 24h normal/1h recent refresh, no query-string URLs, inspect/remove/refresh available. Brain Lab intentionally uses real uncached web and no owner Notion. No extra Docker container required.

Brain Lab on NAS captures raw responses, sources, timing, actual model, memory IDs and execution errors without grading. Public planners use a structured tool, with an explicit task kind and larger output budget. Strict research can attempt one native-generated candidate recovery search and revalidate evidence; optional factual synthesis passes a conservative lexical and citation check against native-approved quotes (not semantic entailment). Recommendation output includes validated counts and credits. Release-year constraints require an explicit event-year predicate, not merely a date on a webpage.

### Stable and experimental release channels
Main publishes the tested image to `stable` and the legacy `experimental` compatibility alias. The dedicated `preview` branch publishes ONLY to `preview`. PR builds never publish. Preview releases must keep persisted data backward-compatible with stable; no destructive schema changes on preview. Channel changes use the same stop/backup/maintenance/verification/rollback path and keep all current data, not an old snapshot. The selected channel is stored in root-owned updater state; the app only queues fixed switch-stable/switch-preview actions. Both channels auto-update when idle once selected. Switching back is a deliberate installation of the stable image and may be a version downgrade. A failed candidate leaves the previous working image running and the selected channel pending a newer compatible build.

**One-time host upgrade:** after this stable build is installed, run as root on Beholder (never while an update is active):

```sh
cd /volume1/docker/mikan/nas
cid=$(docker compose -f compose.yaml -f compose.registry.yaml ps -q mikan)
docker cp "$cid":/app/nas/update-beholder.sh /root/mikan-updater/update-beholder.sh.new
docker cp "$cid":/app/nas/update-control-host.sh /root/mikan-updater/update-control-host.sh.new
chmod 700 /root/mikan-updater/*.sh.new
sh -n /root/mikan-updater/update-beholder.sh.new
sh -n /root/mikan-updater/update-control-host.sh.new
cp -p /root/mikan-updater/update-beholder.sh /root/mikan-updater/update-beholder.sh.bak
cp -p /root/mikan-updater/update-control-host.sh /root/mikan-updater/update-control-host.sh.bak
mv /root/mikan-updater/update-beholder.sh.new /root/mikan-updater/update-beholder.sh
mv /root/mikan-updater/update-control-host.sh.new /root/mikan-updater/update-control-host.sh
sh /root/mikan-updater/update-control-host.sh
```

Temporarily disable the scheduled DSM task during the replacement and re-enable it afterward. Confirm the installed container is the reviewed stable revision before copying scripts. Existing updater stays stable until upgraded; it never self-updates root code. A later status poll exposes the channel selector in Software Updates. No arbitrary branch or registry URL accepted from the browser.

### Experimental native public tool loop (separate branch)
Opt in with `MIKAN_PUBLIC_AGENT=1` in the NAS service environment on an isolated test deployment. NVIDIA only initially; Gemini/OpenRouter retain the existing route. The model receives actual search/read function definitions and tool-result messages, rather than executing a separate web planner. Limits: Simple up to four model calls, two searches and two reads; Strict up to six model calls, three searches and four reads; all share the existing quota ledger. Eight stable numbered sources. Only retrieved source IDs or current user URLs can be read; existing public-IP checks remain. Private memory and Notion are not exposed to the public tool loop. Strict checks the native candidate shortlist when supplied and otherwise uses the existing lexical citation check, not semantic entailment. Nonresearch turns use the ordinary memory/persona chat path. This is an opt-in prototype, not a replacement for the deployed backend; no production publishing from this branch.

Brain Lab on this branch also exposes Research engine > Native tools (experimental) for NVIDIA. The choice is recorded in each JSON report. Test runs use isolated fixtures and the ordinary conversation pipeline remains unchanged unless explicitly enabled with the environment flag. The private-query filter is conservative; explicit no-browse or sensitive disclosures bypass the agent. No current claim is presented when the agent skips an explicitly current lookup. This is not yet live-provider verified.

### Preview: model-led synthesis (revision 2)
The experimental engine exposes only search/read tools and reserves a separate ordinary answer generation (no tool schema; default provider reasoning, 6144/8192-token budget). Simple permits up to four tool decisions plus one answer, Strict six plus one; both reserve one request for synthesis. Legacy typed tasks, native recommendation rejection, and lexical rewriting no longer gate this experimental path. Strict asks the model to check claims and constraints before replying and permits more research; this is not a deterministic factual guarantee. Citation index problems are logged and qualified without discarding useful prose. Discarded public model text is captured only in isolated Brain Lab; production logs contain reason codes, not drafts or reasoning. More source handles, targeted reads, current date, and improved quoted-attribute HTML extraction are included. Legacy engine, privacy/SSRF checks, quota limits and Notion path remain unchanged. No schema migration; preview only.

### Preview: native agent revision 3
The native agent may now finish directly with normal prose, including ordinary chat without executing any public tools. A tool-free fallback synthesis is reserved only for unfinished research, malformed responses or failed lookups. Native Nemotron Ultra requests explicitly enable thinking; reasoning text is not retained. Simple/Strict still have bounded tool calls and shared provider quotas. Numeric search operators are normalized before the existing privacy filter. Rejected queries have specific reason codes; raw rejected text is captured only in isolated Brain Lab. Private memory, raw assistant history, freeform custom persona and owner-specific nicknames are deliberately excluded from tool-enabled requests; typed personality and communication settings are applied there. Explicit private recall can hand off to full private chat with no public tools. This is not yet a unified memory-tool architecture. No database migrations. Stable and legacy engine unchanged. Live NVIDIA reasoning/tool compatibility remains to be verified.

### Preview: native agent revision 4
The Ultra adapter uses NVIDIA's documented `chat_template_kwargs.medium_effort` for Simple mode and high effort for Strict tool turns; normal fallback synthesis uses medium effort. Simple total output is capped at 4096 tokens per call, Strict at 8192 for tool turns and 6144 for synthesis. The hosted endpoint may still overthink; these are total output caps, not a separate guaranteed reasoning ceiling. Native answer truncation triggers at most one compact non-thinking recovery using the same evidence and shared quota, with incomplete output clearly marked when recovery is unavailable. No legacy response behavior changes. Independent reads of already-authorized source handles execute concurrently within existing budgets, while searches retain global pacing and new URL additions stay sequential. Tool results keep model call order and stable source IDs; same-batch guessed handles cannot be authorized by search. Year sequences no longer trigger the shared phone heuristic; conventional contact information and private identities remain blocked (heuristic, not comprehensive PII detection). Explicit factual eligibility constraints should be verified against candidate-level evidence in Simple and Strict, with uncertainty labeled. No database migrations; live provider behavior and answer quality require a repeat benchmark.

### Preview: native agent revision 5
Normalize numeric Unicode source markers (including unsupported line annotations) to ordinary numbered references; still flag missing or invalid source numbers, without claiming semantic verification. Search requests accept max_results (1–4, default 3); return only selected source handles with remaining budgets. Simple permits four searches within four decision rounds, Strict five within six, and up to 20 stable source handles; independent reads and provider pacing remain unchanged. Use the Detroit calendar date, distinguish announcements from actual outcomes, and prefer current primary evidence. Up to four cited public excerpts (or newly retrieved excerpts when citations are absent) are saved in existing assistant message metadata, with original retrieval timestamps, for the immediately following screened turn in the same conversation. Reuse expires after 24 hours; no private documents, prior assistant prose, or query-bearing URLs are carried. Current/explicit verification requests still require a fresh lookup. No database schema migration, stable untouched. New prompt guidance and synthetic regression tests are not proof of semantic accuracy; live benchmark required.

### Preview: provider quota diagnostics
Brain Lab polls the existing NAS request ledger for rolling 60-second attempts, local remaining allowance, daily OpenRouter usage and cooldown. The provider adapter records only HTTP status and allowlisted numeric rate-limit/Retry-After headers (no body, credentials, or prompt); live response metadata is in-memory per server session, and quota failure snapshots persist in existing report JSON. Distinguish upstream HTTP 429 from local minute/day guard and cooldown. Export completed or partial reports directly from the run monitor, including the last received snapshot during a connection failure. No automatic retries or quota limit changes in this diagnostic revision. Existing reports remain readable.

### Preview: Groq free-tier trial
Configure Groq in Models & providers using a key created at https://console.groq.com/keys in a free organization. Select GPT-OSS-120B (default) or GPT-OSS-20B. This uses Groq's OpenAI-compatible chat completions endpoint, model-specific reasoning effort, native local tool calls in the experimental Brain Lab engine, and the existing chat/memory infrastructure. No automatic model/provider fallback, no billing setup. The NAS cannot verify your account's billing tier; the free organization is required for zero-cost use. Local request guards are 30/min and 1000 per UTC day across Groq models, not the actual provider token allowance. Free GPT-OSS limits are currently 8000 tokens/min and 200000/day; research and background learning can exhaust them earlier. Compact agent previews and a 2048-token generation cap (3072 for high effort) reduce, but cannot eliminate, 429s. Start with Research Off, 16000-character history or shorter chats, and memory extraction disabled for the first latency comparison. Native tools selectable in Brain Lab; regular chat keeps the existing opt-in engine setting. Keys remain server-side. No desktop provider changes, database migrations or stable release changes. Live Groq compatibility must be verified.

### Preview: interactive thinking effort and conversational focus
The composer now offers a persisted, model-aware reasoning dropdown: GPT-OSS Low/Medium/High (Medium default), Nemotron Ultra Auto/Off/Medium/High. Unsupported models hide it. The selected effort applies to interactive answers and the native agent's tool calls, not memory extraction or auxiliary planners; truncation recovery can deliberately use lower effort. Brain Lab uses the saved provider setting. NAS memory recall now rejects weaker incidental overlaps on ordinary turns, retains explicit recall, and filters unrelated earlier session excerpts. Knowledge planning requires actual reference context rather than merely detecting a proper name. Name-only references to a private document may need its title or writing context. Added a synthetic quoted-ticket conversation scenario for human review. No new inference pass or database migration; actual chat quality and mobile layout require live verification.

### Preview: native live chat and dialogue voice
Settings → Web research has a persistent engine choice (native by default in the running NAS service, legacy selectable). Supported Groq/NVIDIA models use the existing native public agent when research is enabled; others retain the legacy planner. Explicit short emotional reactions bypass public research and use full private chat context. The native public route retains screened user turns, typed preferences and generic examples, not private memories, custom prompts or custom example dialogue. Personality → Example dialogue allows private owner-authored examples; general style guidance applies to both routes. Groq tool rounds and synthesis excerpts are bounded more tightly to reduce token consumption, but no guarantee against upstream 429. No destructive migration; additional settings table only.

### Preview: token usage tracker
The NAS records numeric provider-reported usage at the shared inference wrapper, including regular chat/research, Brain Lab and background memory jobs. The authenticated /api/token-usage endpoint reports per-model/provider rolling 1m, 1h and 24h totals and UTC-day totals. Controls show a compact selected-model table; Models & providers shows model/provider views and 24h source breakdown. Output includes reasoning (not double counted); missing counts and failures are labeled, never estimated as actual provider usage. Data starts with this release and is retained for 30 days in SQLite. Groq's advertised 8K TPM is a reference, not a guarantee of remaining capacity; rejected/reserved tokens, outside requests and provider quota algorithms may differ. No inference or new external services are used by the tracker.

### Preview: Cerebras GPT-OSS-120B
Select Cerebras → gpt-oss-120b in Models & providers, enter your API key, and Save & select. Uses https://api.cerebras.ai/v1/chat/completions with native tool calls, streaming chat, Low/Medium/High reasoning (default Medium), shared memories, and the token tracker. The local request cap defaults to 5 RPM for the trial; explicitly select Paid (1,000 RPM) only after upgrading your Cerebras account. Local tier choice does not purchase credits or change billing. Native research uses compact evidence/round limits to leave room for an answer. Cerebras enforces additional token quotas and estimates output reservations; actual usage can differ. Brain Lab remains conservatively paced. API key never exposed to browser responses. Existing providers unchanged; no automatic fallback or billing action. Reference: https://inference-docs.cerebras.ai/models/openai-oss.md and https://inference-docs.cerebras.ai/support/rate-limits.md.

### Preview: foreground chat priority
The NAS memory worker waits at least 90 seconds after startup, a new chat or the end of an interactive reply. It only starts if three local request slots remain, preserving two for foreground work. A valid chat request claims the foreground slot, aborts and drains an in-flight background inference, then proceeds without requiring a resend. Interrupted jobs return to the queue (or finish if capture was disabled); interrupted session notes do not advance their watermark. No overlapping provider inference is introduced. The API reports memoryBusy separately from foreground busy; admin changes retain their existing exclusivity safeguards. Provider token usage and real rate limits still apply, including requests aborted after transmission. No automatic provider retry.


### Local semantic memory recall (native companion)
The packaged NAS image includes the MIT-licensed [BAAI/bge-small-en-v1.5](https://huggingface.co/BAAI/bge-small-en-v1.5) model, pinned to revision `c5ac6c397e27c80e0229ec647987f2e553fc0ba9`, quantized ONNX, CPU only. BGE retrieval uses the model's documented query prefix and normalized CLS pooling. The original MiniLM model failed the real hometown retrieval test; the replacement must pass the same assertion. Model and tokenizer download at image build, never during a conversation. Queries and owner facts are embedded on Beholder, without a remote embedding service or another chat-model call. The SQLite `nas_memory_vectors` cache is derived from the original fact text, category and tags; changes invalidate vectors and deleting a fact cascades. Cold indexing covers up to 128 facts per lookup; report coverage and failures, then fall back to lexical retrieval. `MIKAN_EMBEDDINGS_DISABLED=1` disables embeddings (restart required). Source checkouts without the packaged model use lexical fallback. Initial indexing latency and peak RAM on the actual NAS need measurement. This adds no vector database. The model is primarily English; multilingual quality is not established.

Automatic owner memories with assistant-only details or unsupported numbers go to the existing review queue. This is not an entailment guarantee. Current assistant output is omitted from owner-only extraction requests; the assistant reply is supplied when character capture is enabled, but is not evidence for owner facts. Previously saved records are retained, not automatically rewritten; retrieved automatic facts include the stored owner source quote when available.

### Arli AI (NAS)
Save your subscription API key in Models & providers → Arli AI (or use ARLIAI_API_KEY in .env). Load the account model list, choose an exact model ID, and Save & select. Initial suggested model Qwen3.8-27B is a catalog identifier, not a guarantee of availability or tool compatibility. The adapter uses https://api.arliai.com/v1/chat/completions with n=1, sequential native tool rounds, and hidden reasoning; the entire request/stream is protected by a process-wide one-generation guard. A foreground turn drains a running Arli learning call instead of immediately disconnecting it. Existing other clients using the same account can still cause provider concurrency rejections. No local RPM/day cap for Arli, existing 429 cooldown and token metering remain. Account catalog refresh reads /v1/models, caches names until restart/key change and never exposes credentials. Brain Lab supports sequential 24-turn runs with no imposed interval. Hindsight's separate configured LLM and storage are unchanged. No automatic fallback or paid provider switch.
Docs: https://www.arliai.com/docs/api/text and https://www.arliai.com/docs/api/models .

### Native streaming and inference performance
Current workspace clients opt into native-agent streaming for NVIDIA, Arli, Groq and Cerebras. The agent assembles fragmented OpenAI-compatible tool calls server-side, does not display reasoning fields or tool arguments, and replaces provisional text if a tool call supersedes it. The saved final message remains authoritative. Legacy clients remain buffered. Settings → Inference performance includes a global native-streaming toggle (default on); disable for an incompatible model. There is no automatic retry. Arli still allows only one in-flight generation. Streamed tool and content handling needs validation against real provider/model combinations.

Performance history uses existing 30-day request records and retained chat / Brain Lab traces, with new request header/first-output timing and transport type for future calls. The settings page offers 24h/7d/30d, comparisons by provider and exact requested model, mean/median/P95/min/max, daily trends, source/stage breakdowns, failure counts and Copy report (JSON numeric telemetry, no chat content/credentials). Older records lack new measurements; external Hindsight inference is not tracked by this request ledger (chat retrieval stages are included). Timings are server-observed; provider queue, prefill, reasoning and network may overlap, and cannot be individually inferred from these measurements.

### Stop and model switching
Workspace Stop sends an authenticated cancellation for the current unique chat operation. The NAS aborts the generation signal and does not commit a cancelled assistant draft. The original message can be retried. A disconnected browser alone is not a stop request. Busy-state refresh is independent of the 30-second model catalog poll. Provider settings can change during background learning/Hindsight jobs; running learning gets interrupted, with an already dispatched Arli background generation drained before any new chat generation. Cancellation is cooperative: non-abortable tools may need to finish and provider-side cancellation/account-slot release is not guaranteed by closing the local HTTP request. No automatic retry.


### Model browsing
The companion model switcher, provider settings and Brain Lab share a searchable modal picker. Filter by provider, search names and exact IDs, and inspect the original identifier under every readable label. The selected model appears first; results are paged locally. Provider settings are grouped into individual provider panels plus Usage and Budgets, preserving unsaved drafts while switching sections. Arli catalog can be refreshed from the companion picker or provider settings; provider requests and exact IDs are unchanged. The Arli account model catalog persists locally across restarts, scoped to the configured credential fingerprint.

### Custom OpenAI-compatible API (NAS)

In Models & providers → Custom API, enter a trusted HTTPS API base (e.g. https://api.deepinfra.com/v1/openai or another provider's documented base), plus its key. Save, load available models using GET /models, choose an exact model ID, then Save & select. Manual ID entry works without discovery. The server appends /chat/completions, uses Bearer authentication and standard Chat Completions JSON/SSE, and stores credentials and the discovered catalog server-side. Redirects are rejected; changing endpoints requires explicitly supplying a key again or removing the old key first. Do not enter keys in the URL or model ID. One custom connection slot, configured from the NAS UI, not .env. No automatic purchases, provider fallback or imposed free-tier quota; the upstream account may bill requests. Native tools can be disabled for compatibility, and Brain Lab supports sequential batches of up to 12 turns. Model-specific parameters, image input, unusual tool schemas and nonstandard endpoints are not guaranteed. Hindsight configuration is unchanged. Existing named providers remain available.

### Mobile performance exports
Copy compact all-model summary or selected-model details, or download full JSON using the existing Android-compatible document picker filename. Failed automatic copy exposes selectable text. Failed catalog refresh preserves the last successful list; key changes invalidate it. No extra inference calls. Live Android validation remains required.

## Private music library metadata API

Optional, disabled until a catalog is generated. GET /api/music-library uses the existing Mikan bearer authentication, returns metadata only, and accepts q (artist, album, genre or track substring), limit (1–200, default 50), and offset (default 0). Response includes total, nextOffset and generatedAt. The data is local and is not added to model prompts or memory. No public endpoint, audio download, arbitrary file path or write API is provided. A 503 means no readable catalog yet. Folder-derived records have unknown year/genre and no inferred tracklist; album.nfo metadata is local evidence, not independently verified release data.

After installing the new image on Beholder, run the following on the NAS (adjust sudo as needed). Use the running image, no registry token in the command. The temporary exporter has no network, music mounted read-only, and only a dedicated catalog subdirectory writable. The existing managed updater and Compose files do not need modification. Do not run during an update. The container runs as the existing node UID/GID 1000; grant read/traverse access to the music folder via DSM ACL if required, not blanket permissions.

```sh
cd /volume1/docker/mikan/nas
sudo mkdir -p data/music-library
sudo chown 1000:1000 data/music-library
sudo chmod 700 data/music-library
cid=$(sudo docker compose -f compose.yaml -f compose.registry.yaml ps -q mikan)
image=$(sudo docker inspect -f '{{.Image}}' "$cid")
sudo docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 256m --user 1000:1000 \
  -v /volume1/music:/music:ro \
  -v /volume1/docker/mikan/nas/data/music-library:/catalog:rw \
  --entrypoint node "$image" /app/nas/music-library.mjs /music /catalog/catalog.json
```

Repeat the exporter whenever the collection changes. For a one-time transfer to ChatGPT, copy only catalog.json to your own device (e.g. via DSM File Station if your account can read it, or authenticated HTTP export via paginated API), then upload it to the chat. ChatGPT cannot automatically access private tailnet addresses. Never send your Mikan access key, publish the catalog to Git, or enable Tailscale Funnel just for this feature. The catalog resides in data and is included in existing private backups. No audio is copied.


## Workshop task sync

Set `MIKAN_WORKSHOP_REPOSITORY` to the private GitHub repository in `owner/name` form and
`MIKAN_WORKSHOP_GITHUB_TOKEN` to a fine-grained token with **Contents: Read-only** for that repository.
Set these in the existing private Beholder environment and recreate the Mikan container to load them.
`MIKAN_WORKSHOP_BRANCH` defaults to `main`. Keep the token out of source control and the Android app.

Workshop reads files named `*.task.md` in `inbox/` or below `projects/<category>/<project>/`.
Give each project or subproject a `README.md` with its display name as the first H1. Tasks and ideas group under the closest project README.
Ordinary `.md` files in the same folders appear under Ideas, with the first H1 or a display title from the filename. Workshop uses README files for project labels.
A task file contains one heading, a required status and an optional due date.

```markdown
# Try the new widget layout

Status: open
Due: 2027-01-15
```

Status can be `open`, `in-progress`, or `done`. The app links back to the task file.
Beholder checks GitHub on demand at most once every 50 seconds, using conditional tree reads and
reusing unchanged Markdown blobs by SHA. A refresh publishes the whole list after it succeeds.
Workshop uses a scoped read-only NAS credential and keeps its last good snapshot offline.
Use Chronomancer to schedule notifications.

### Preview: optional local conversation checkpoints

Control Center → Models & providers → Budgets: enable Automatic context compaction (off by default), choose the trigger in characters (24,000 default, bounded by the normal history budget), and a checkpoint output target in tokens (2,000 default). Only host-pinned local native/Foundation chat is eligible; no cloud fallback, tools, or background memory extraction are used for checkpoint generation. The original transcript is unchanged. Older complete exchanges are summarized in bounded batches, retaining the two latest exchanges when they fit; the initial backlog may take up to four extra calls per turn. If the summary fails or is deferred, the original sliding history remains available and any previously successful checkpoint is kept. No summary is proof of a source read. Turning the setting off ignores the checkpoint; deleting a conversation removes its checkpoint. Brain Lab shows estimated dialogue sizes before/after and first-request character breakdown alongside provider-reported tokens. The authenticated conversation export includes the saved derived checkpoint, not a new public or global memory. Compare the same long conversation with and without compaction before tuning further; summary fidelity and tool selection still require live-model validation.
