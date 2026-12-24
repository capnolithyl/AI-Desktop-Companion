# Beholder and Pocket Mikan checkpoint · 2026-12-24

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Creative writing / local agent

Directed sync #188 verified: 145 active, 262 paused retained; all-workspace sync exceeded the block guard. Strata MTP off after AMDGPU reset; causality unconfirmed.

0.9.97 (#190) live: original approved scene extraction worked in Brain Lab; subsequent chapters exposed false completeness when scene approval labels varied, context exhaustion and repeated document lookup. Direct inspection confirmed mixed labels; do not invent approval or treat partial sections as a complete manuscript.

0.9.98 (#191) live and build hashes matched. Generic outlines, ordered ranges, revision-checked cursors and context-aware retrieval loaded a complete chapter; subsequent lookup returned invalid ID/scope and serialized tool syntax, then prose-only retry failed. No evidence of context exhaustion in that failure. Exact rejected ID/scope not present in ordinary receipt.

Proposed 0.9.99: turn-local document references, distinct validation errors, bounded continuation after repeated search or invalid read, and strict recovery of complete local read-only knowledge tool frames through the ordinary validation path. Forced prose cannot execute tools; one existing local prose-only retry remains. No cloud fallback, cache reset or manuscript content in GitHub. 256 NAS/Notion/Dungeon tests passed locally (synthetic fixtures); verify CI and obtain merge/deploy approval before live replay. See `nas/companion-agent.mjs`, `nas/local-tool-protocol.mjs`, `nas/knowledge.mjs`, [tracking](https://trello.com/c/N6GxkJoj).

## Obsidian first

Dec 19 · Baseline approved Dungeon Markdown with Foundations, personality and current chat before tuning Hindsight. Preserve both banks. Research freshness unverified.

[PR #185](https://github.com/capnolithyl/AI-Desktop-Companion/pull/185) targets preview 0.9.92-nas. Local NAS build, 309 NAS and 212 brain tests passed. Simulated tools and persistence passed; Chromium verified Lab and engine switching. Live recall/latency unmeasured.

1. With local inference, Foundations, whole Markdown and Web research Off, enable **Memory engine & dreaming → Use Obsidian only**. Chat/Lab pause Hindsight, indexed fallback, SQLite recall and learning; switching off restores settings.
2. Brain Lab 2.0 → Run Obsidian baseline, private search unchecked. Ten fresh chats, twelve sequential turns. Keep the JSON report private. Separate Foundation context from retrieval. Check selection, interpretation, latency, calls and tokens; no auto-grading. See `src/web/brain-prompts.ts`, `nas/dungeon-files.mjs`, `nas/server.mjs`, [Lab](https://trello.com/c/YPCt3BuU) and [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Original hardware wording returned unrelated items twice. Model wording found mixed evidence. Nine successful probes took 7.485–9.714 s, one timed out. Preserve the owner-text privacy boundary in `nas/turn.mjs`.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

#181 Workshop sync verified on 0.9.88-nas with Launcher 1.21.0.

Idea Atlas #182–184 shipped through 0.9.91 with scoped graph, hierarchy filters, fullscreen and hover highlights. Owner verified earlier graph; latest Atlas controls need live check.
