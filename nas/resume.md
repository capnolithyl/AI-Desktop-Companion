# Beholder and Pocket Mikan checkpoint · 2026-12-22

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Creative writing

[PR #186](https://github.com/capnolithyl/AI-Desktop-Companion/pull/186) merged. 310 NAS tests and publication passed. Verified 0.9.93-nas live. Knowledge & Notion → Creative writing enabled for synced pages in private local chat. Cloud setting unchanged. Disable writing during strict baseline. Sync and cached scene links verified. Local inference returned HTTP 502 twice before tool use. Restore inference, retry chapter lookup and verify intended project sharing. [Tracking](https://trello.com/c/N6GxkJoj).\n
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

[PR #181](https://github.com/capnolithyl/AI-Desktop-Companion/pull/181) merged into preview at `5cc3e446`. On December 18, Beholder’s live UI showed v0.9.88-nas after the [preview publication](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50315407866) passed. Launcher 1.21.0 (121) is published. Owner confirmed live Workshop sync after configuring Beholder.

Idea Atlas #182 deployed on 0.9.89: scoped login, sync and note retrieval verified. #183 radial constellations live verified on 0.9.90 by owner screenshot. Filtering left unrelated project nodes visible. #184 merged into preview for 0.9.91 with hierarchical category/project/subproject selectors, scoped graph, larger labels, category hues, neighbor highlight and fullscreen. [Smoke tests passed](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50360505308). The NAS UI reports 0.9.91. Atlas controls still need a separate live check.
