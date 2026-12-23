# Beholder and Pocket Mikan checkpoint · 2026-12-23

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Creative writing

[PR #186](https://github.com/capnolithyl/AI-Desktop-Companion/pull/186) merged; 310 NAS tests and publication passed. Verified 0.9.93-nas live; private local writing enabled, cloud permission unchanged. Local inference recovered. Expanded Notion sharing discovered additional pages; sync failed after 400, 262 cached pages preserved. No 400-page cap: source bounds 1,000 objects, 30,000 blocks, 16M characters. UI hid job.error. Original upstream cause pending owner error receipt. [PR #187](https://github.com/capnolithyl/AI-Desktop-Companion/pull/187) targets 0.9.94 with bounded retries, visible error/retry status, atomic cache retained. Five synthetic tests passed including 450 pages and failure at 401. CI pending; no merge/deploy before approval. After updating, sync and verify private lookup; disable writing for strict baseline. [Tracking](https://trello.com/c/N6GxkJoj).
## Obsidian first

Dec 19 decision · Evaluate original approved Dungeon Markdown with Foundations, personality and current chat before spending more time tuning Hindsight. No reset, migration or changes to live banks. Current setup uses local Qwen 4 via Strata. Research freshness remains unverified.

[PR #185](https://github.com/capnolithyl/AI-Desktop-Companion/pull/185) targets preview 0.9.92-nas. Local NAS build, 309 NAS and 212 brain tests passed. Tests with simulated model calls verified shared tools, persistence and fail-closed behavior. Chromium smoke test confirmed ten chats, twelve turns, JSON note metadata and switching back to Hindsight. Live recall and latency are unmeasured.

1. Check merge, preview publication and installed version. With local inference, Foundations, whole Markdown and Web research Off, enable **Memory engine & dreaming → Use Obsidian only**. Chat and Brain Lab pause Hindsight, indexed fallback, SQLite recall, learning, imports, audits and dreams. Switching off restores previous settings.
2. Brain Lab 2.0 → Run Obsidian baseline, private search unchecked. Ten fresh chats, twelve sequential turns. Keep the JSON report private. Separate context already present in Foundations from retrieved files. Check missing documentation, selection misses, bad interpretations, uncertainty, unnecessary calls, first text, total and file times, bytes and available tokens. No automatic grading. See `src/web/brain-prompts.ts`, `nas/dungeon-files.mjs`, `nas/server.mjs`, [Lab](https://trello.com/c/YPCt3BuU) and [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Original hardware wording returned unrelated items twice. Model wording found mixed evidence. Nine successful probes took 7.485–9.714 s, one timed out. Preserve the owner-text privacy boundary in `nas/turn.mjs`.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

#181 Workshop sync verified on 0.9.88-nas with Launcher 1.21.0.

Idea Atlas #182–184 shipped through 0.9.91 with scoped graph, hierarchy filters, fullscreen and hover highlights. Owner verified earlier graph; latest Atlas controls need live check.
