# Beholder and Pocket Mikan checkpoint · 2026-12-29

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Experimental local Radiance

Radiance 2.14.0 RDNA4 self-test passed; full GPU suite incomplete. User service/auth/restart verified. Qwen4 IQ4R 32K; #193/#194 live. Follow-up 20.41→3.47s (3584/4170 cached). Synthetic buffered 20.09/2.93s vs warm SSE 1.49/0.27s; cache confounds transport. Live tools completed (37–63s, 3–4 calls; prefill dominates); accuracy unverified. #195 live 37f935fc: prefill cancellation, mid-decode abort after 2352 tokens (119.6 t/s), unrelated follow-up 2.94s, explicit retry 5.37s with previous attempt preserved. #196 merged 0.9.100; last live 0.9.99. [#197](https://github.com/capnolithyl/AI-Desktop-Companion/pull/197) 0.9.101 guarded provisional Radiance Off-mode snapshots; structural suffixes held, tool transition clears preview, final validation unchanged except leading reasoning markup rejection. 22 synthetic tests passed; owner confirms visible streaming. Build/timing unverified. Next streaming tools/cancel, retrieval latency and Brain Lab; unmarked deliberation may surface. Strata rollback retained; IPv6 audit pending; no fallback/Hindsight migration.

## Creative writing / local agent

Directed sync #188 verified: 145 active, 262 paused retained; all-workspace sync exceeded the block guard. Strata MTP off after AMDGPU reset; causality unconfirmed.

0.9.97–98 (#190–191) live: ordered complete chapter retrieval succeeded; inconsistent scene labels caused false completeness, then invalid ID/scope and serialized tool syntax caused failed prose recovery. No evidence of context exhaustion in latest failure.

0.9.99 (#192 merged into preview; live version unverified): turn-local document references, distinct validation errors, bounded continuation after repeated search or invalid read, and strict recovery of complete local read-only knowledge tool frames through the ordinary validation path. Forced prose cannot execute tools; one existing local prose-only retry remains. No cloud fallback, cache reset or manuscript content in GitHub. 256 synthetic tests passed; live replay pending. See `nas/companion-agent.mjs`, `nas/local-tool-protocol.mjs`, `nas/knowledge.mjs`, [tracking](https://trello.com/c/N6GxkJoj).

## Obsidian first

Dec 19 · Baseline approved Dungeon Markdown with Foundations, personality and current chat before tuning Hindsight. Preserve both banks. Research freshness unverified.

[PR #185](https://github.com/capnolithyl/AI-Desktop-Companion/pull/185) targets preview 0.9.92-nas. Local NAS build, 309 NAS and 212 brain tests passed. Simulated tools and persistence passed; Chromium verified Lab and engine switching. Live recall/latency unmeasured.

1. With local inference, Foundations, whole Markdown and Web research Off, enable **Memory engine & dreaming → Use Obsidian only**. Chat/Lab pause Hindsight, indexed fallback, SQLite recall and learning; switching off restores settings.
2. Brain Lab 2.0 → Run Obsidian baseline, private search unchecked. Ten fresh chats, twelve sequential turns. Keep the JSON report private. Separate Foundation context from retrieval. Check selection, interpretation, latency, calls and tokens; no auto-grading. See `src/web/brain-prompts.ts`, `nas/dungeon-files.mjs`, `nas/server.mjs`, [Lab](https://trello.com/c/YPCt3BuU) and [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Recall gave mixed evidence, ~7.5–9.7s and one timeout. Preserve owner-text privacy boundary.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

#181 sync verified. Atlas #182–184 shipped; latest controls need live check.

