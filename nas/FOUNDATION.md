# Private Foundation and local recall (opt-in)
 
The two owner-approved Obsidian files are read on each private chat turn, not imported or copied into a database. No vault content belongs in Git. Only the fixed /guardian.md and /keeper.md paths are read, each bounded to 8 KiB, regular files only, with strict flat frontmatter validation. Both must validate or the turn fails without inference. Both require status: approved, scope: private, retrieval: startup, startup: true and auto_index: false; memory_type is character-foundation or owner-foundation respectively. Do not put credentials in notes.

Enable only with MIKAN_FOUNDATION_ENABLED=1 and the approved inference lock (arli or host-pinned custom local inference). Use the existing Web research Off setting for private Foundation conversations. Auto/Strict chats do not load these notes. A chat that has received Foundations stays private: switching back to public research requires a new conversation. Private chats load both notes on each turn and use the existing native agent with optional read-only local Hindsight owner/character recall and indexed Dungeon search. No ordinary public web or Notion/cached-web tools. Background extraction is off by default; see the optional local owner capture section. Recall is model-selected on demand, not automatic; no recall is needed for casual chat. The local service receives only bounded owner-authored text (current question and at most one prior owner message for Hindsight), not model-generated search terms, Foundation text or assistant dialogue. Duplicate recall of a scope or Dungeon within the same turn is rejected. A private agent is limited to four model calls; if neither private tool is configured, the original single-call private path remains. Diagnostics record counts and actual recall engine, not retrieved facts or generated query text. Ordinary chats retain the existing tools. Private chat history is excluded from cross-chat recall, session summaries and SQLite-to-Hindsight message/summary imports. Explicit owner exports still contain the conversation. This is a prospective boundary, not an erasure of data previously captured or a protection against manually copying text, backing up the vault, or rolling back to software that ignores the privacy marker.

## Local owner memory capture (optional, default off)

The original read-only privacy policy remains the default, including Arli mode. After verifying both host-pinned local chat inference and the independent local Hindsight LLM, set `MIKAN_FOUNDATION_OWNER_CAPTURE=1` in the host .env and recreate Mikan when idle. Requires Foundation enabled, custom inference lock, local Hindsight selected, and existing owner capture consent. Only completed private Web Off turns with no Dungeon/public reference use in the bounded recent history or turn, no private-search opt-in, and no truncated answer can enqueue the original owner message. The existing eligibility, secret checks, retention mission, idle queue and limits still apply. Assistant messages, character capture from private turns, retrieved notes, tool results and Foundation text are not automatically enqueued; private dialogue recall and historical imports stay excluded. The model still decides which explicitly stated facts are worth storing; it is not a DLP guarantee or a reliable quote detector. Captured facts enter the existing owner bank and may be recalled in other conversations under existing memory policy; they are not a separate private-only bank.

The worker holds queued private rows when the option is disabled or on the legacy backend. Before changing Hindsight's independent provider or rolling back to an older application image, disable capture and verify there are no queued/in-flight private records (or explicitly clear queued records via the capture opt-out); older worker versions do not know this guard. Do not change Hindsight to cloud while private processing is active. Already retained facts remain in the owner bank. No existing conversations are backfilled. This feature does not verify the Hindsight server's independent LLM configuration; the operator must keep it local. Public research approval and Foundation chat routing restrictions are unchanged.

## Beholder deployment

Add the following to the existing host-only compose.registry.yaml under services.mikan, preserving all other settings and the existing /data mount. Use the actual local approved GID and absolute paths, never commit the owner's file contents:

    group_add:
      - "65537"
    environment:
      MIKAN_FOUNDATION_ENABLED: "1"
    volumes:
      - type: bind
        source: /volume1/Marcus/The Dungeon/Private/The Guardian/Guardian - Foundation.md
        target: /guardian.md
        read_only: true
        bind:
          create_host_path: false
      - type: bind
        source: /volume1/Marcus/The Dungeon/Private/The Keeper/Keeper - Foundation.md
        target: /keeper.md
        read_only: true
        bind:
          create_host_path: false

The fixed host ACLs and read-only mounts must be tested first. Existing updater uses the same two Compose files; validate the merged service configuration, not a dump containing secrets. Deploy the reviewed image via the normal managed updater when idle. Do not restart the live container before that. Test a fresh Web Off chat and a separate public chat; confirm Foundation activity shows only counts, no note text, and no Hindsight learning job is created for the private chat. Obsidian may replace a file inode on save, so a single-file bind mount may continue reading the old file. Test actual edits and ACL preservation before promising hot reload; until verified, recreate the container safely after a note replacement. No broad directory mount is introduced in this phase.

Phase 2a restores local read-only recall using the existing local Hindsight banks and indexed shared Dungeon. No new mounts or permissions. Phase 2b still requires explicit approval/mounting of additional original Markdown notes and note provenance/coverage. Review Only remains unmounted. No automatic private indexing or writes. Public Auto/Strict chats still omit private Foundations; a separate safe public-research architecture remains future work.

## Phase 2b: direct full-note retrieval and live runtime context

Each turn's conversational answer receives a small runtime snapshot of the selected provider/model, host, configured memory engine/backend and available capabilities. No credentials, endpoints or full config objects are inserted. Model changes apply on the next turn of the same chat. This describes the requested model, not an independently verified upstream identity.

To enable original Markdown, retain existing Foundation mounts and append to the host-only compose.registry.yaml service volumes (do NOT mount the whole vault or Private):

    - type: bind
      source: /volume1/Marcus/The Dungeon/Shared
      target: /dungeon-shared
      read_only: true
      bind:
        create_host_path: false

Optionally mount only the approved exact root notes Entrance.md and The First Expedition.md as /dungeon-entrance.md and /dungeon-expedition.md, read-only, create_host_path false. Grant the dedicated reader group read/traverse only on the Shared tree and read on these exact root files; verify actual container access before restart. Enable MIKAN_DUNGEON_FILES_ENABLED: "1" under the existing environment mapping. Existing MIKAN_FOUNDATION_ENABLED and Arli lock remain required. Never grant broad vault access. Shared and optional root notes are the same directory allowlist as Dungeon Sync. Hidden/system paths, symlinks, Review Only/Private paths and explicit restrictive frontmatter are excluded; unreadable or oversized notes are reported as omissions, not partially delivered. No new database, indexing, network requests or write tools. Direct reader replaces indexed Dungeon search only within Foundation mode when explicitly enabled; existing nonprivate routes are unchanged.

The tool selects relevant entire Markdown files by local title/body token matching, or all approved files when requested, and returns relative paths, file modification time (not event date), full Markdown and counts. MIKAN_DUNGEON_MAX_BYTES defaults to 262144 serialized bytes, adjustable 4096–1048576. This is an application ceiling, not a guarantee that every selectable model/provider accepts that many tokens; lower it for smaller models. History, system prompt and output also consume context. Never split individual files; report any skipped files. No corpus contents in diagnostics. No automatic transfer of private Foundations to the local retrieval service; the model-generated direct-file query is evaluated inside the Mikan process only. Additional private original notes still require explicit approval and mounts; Review Only remains excluded.

## Phase 3a: private proposal inbox and reviewed new-note publishing

Enable MIKAN_DUNGEON_PROPOSALS_ENABLED: "1" with original-file retrieval and Foundation enabled. In private Web research Off chats, ask Mikan to draft a new note and submit for review. The propose_dungeon_notes tool stages up to four complete bodies in a dedicated SQLite table. No vault file is touched by a model call. Pending drafts can survive a failed chat reply; review the actual queue, not the model's claims. Exact duplicate pending content in the same chat is reused. Queue limit: 40 pending, 200 retained records. Settings > Dungeon proposals shows full literal Markdown, reason, filename, and status; reject or dismiss resolved records there. Dismissing/deleting the chat record does not delete published files. Private proposal bodies are stored in /data and its existing private backups; never publish those backups to Git. No model approval or write tool exists. Ordinary questions about named projects should use read_dungeon when documented information materially helps, without requiring the owner to mention the vault. Model tool choice is not guaranteed.

Optional owner-approved publishing: create a NEW dedicated directory /volume1/Marcus/The Dungeon/Private/The Guardian/Approved Drafts. Grant only the Mikan container's dedicated reader group the additional permissions needed to create/read new files in that exact directory, and retain the owner's existing read/write access; do not grant write on Shared, Foundations, Private parents, or Review Only. Mount only that directory in host-only compose.registry.yaml:

    - type: bind
      source: /volume1/Marcus/The Dungeon/Private/The Guardian/Approved Drafts
      target: /dungeon-approved-drafts
      read_only: false
      bind:
        create_host_path: false

Set MIKAN_DUNGEON_PUBLISH_ENABLED: "1" alongside the proposal flag. Verify container ACLs before enabling. Approval requires authenticated explicit confirmation of the exact draft digest; generated UUID-based filename, atomic new-file creation, no overwrites. The host generates private/manual/non-indexed frontmatter; no model-provided path or frontmatter. Rejection makes no file. The inbox is not part of the existing Shared read allowlist, Git sync or Hindsight indexing. Moving approved drafts into other folders and editing existing notes remain owner actions. No existing note changes or promotion to Shared in this phase. The dedicated writable directory is intentionally separate from all read mounts; OS access is still wider than the application's create-only API within that directory. Test owner visibility of the new file and permissions on DSM.

## Phase 3b: relevance, actionable diagnostics and familiar technical voice

Relevant reads rank complete eligible notes by title/heading/alias/tag matches, specific phrases, corpus-relative term rarity and bounded Obsidian link expansion. At most eight files are selected before the existing serialized-byte budget. `scope=all` bypasses relevance selection and retains the complete-collection behavior. Counts distinguish candidate matches, selected files, relevance omissions, byte-budget omissions and unavailable files. Missing scope defaults to relevant; malformed queries receive explicit error codes and corrective guidance. Failed argument validation does not consume the successful Dungeon-read scope; the model may correct arguments within the existing per-turn request budget. Filesystem failures and per-file unavailability report fixed codes/counts, never paths, raw arguments or private contents. No new retrieval source or permission changes. Model-selected retrieval remains on demand; exact relevance and personality need live validation.

New draft filenames preserve sanitized human titles (for example Mikan - Working Style.md), with a short UUID suffix only on collision and a full UUID fallback. Collision checks include existing draft records and names in the dedicated output directory, case-insensitively. Publishing still rejects a conflicting target without overwriting. Existing approved files and legacy pending UUID filenames are unchanged. The private approval boundary, generated frontmatter, and no-auto-index behavior remain unchanged. No new host flags or mounts.

## Foreground Arli generation budgets and retry diagnostics

Models & providers → Budgets exposes Arli completion tokens (4,096 / 8,192 / 16,384 / 32,768; default 16,384) and request timeout (120 / 180 / 300 / 600 seconds; default 300). These are provider-wide preferences, not a guarantee of support by every routed model. Hidden reasoning is counted in completion tokens when the provider reports it. The timeout applies to each foreground request; private turns retain their four-call cap, and background memory requests retain 120 seconds and their own generation limits. No automatic retry or provider fallback is added. Existing provider settings files gain defaults without migration.

For native Arli chat, a length-terminated response containing usable prose and no partial tool calls can be retained with a visible incomplete-response warning and truncated metadata. Such a reply is not captured as new memory. Reasoning-only output and truncated tool calls still fail closed; structured extraction is unchanged. Retry diagnostics retain the ten most recent previous failed attempts in the user message while unanswered and transfer them to the completed assistant message on success. Chat exports and conversation log include these records; no extra prompts, raw upstream errors or private tool arguments are recorded. HTTP timeouts have a specific request-timeout code. Provider/proxy limits may be lower than the selected app timeout.

## Phase 5a: owner-approved private search previews

Web research Off and Arli-only Foundation mode remain the private boundary. The NAS workspace offers a per-message opt-in checkbox, reset after sending. If selected, Mikan may request one concise public query through a separate tool. The active chat stream displays the exact validated query, SearXNG destination (including its configured upstream engines) and Approve/Deny controls. No network request is made until the authenticated approval endpoint matches the active in-memory request ID and query digest. Approvals expire after 90 seconds; disconnect, cancellation, denial and restart do not authorize a search. The exact displayed query is sent once, without conversation or memory content attached. Credential checks and existing identity/query filters are defense in depth; owner review is still necessary because arbitrary sensitive text cannot be reliably detected. Only bounded public search previews return to the private agent; do not treat them as verified page contents. Page reads, redirect handling, reusable approval policies and cross-device pending-approval recovery are out of scope for this slice. Ordinary public web and private memory paths remain unchanged; no automatic private memory capture, new provider, or additional host configuration. Existing four-call cap remains. Test with synthetic data before real private content. No search query in activity logs; explicit private chat exports may contain discussion or source evidence.
