# Beholder and Pocket Mikan checkpoint · 2026-12-23

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Creative writing / local agent

[#188](https://github.com/capnolithyl/AI-Desktop-Companion/pull/188) merged and live 0.9.95-nas, commit f7d6e9d, matching backend hashes. Directed sync succeeded: 145 active pages, 262 paused retained (407 total). Prior all-workspace sync hit 30,000-block guard; original failure at 400 not independently confirmed.

Owner test: AMDGPU compute queue reset during local Strata inference; MTP disabled after reboot, subsequent four model calls completed without another reset. Cause not established. Local test found 40 documents, one failed read, one complete cached page, final answer rejected as tool syntax; zero reused prompt tokens. No raw rejected output retained. No quota or cloud call indicated.

0.9.96 PR branch `fix/local-agent-recovery-notion`: local-aware errors, bounded prose-only retry without tool execution, buffered local previews, safe typed knowledge read failures, raw response content only in explicit private Brain Lab export. Stable local private system prefix, runtime budget in tool results; report cached-token counts when provided. Project paths and scope hints, dark dropdowns. Existing cache/permissions unchanged. Full CI and original live replay pending. Refresh page list to backfill known paths; active sync fills actual traversal paths. Keep MTP off for comparison; measure prompt reuse in engine log. [Tracking](https://trello.com/c/N6GxkJoj).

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
