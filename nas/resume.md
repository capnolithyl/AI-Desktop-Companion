# Beholder and Pocket Mikan checkpoint · 2026-12-30

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Experimental local Radiance

Radiance 2.14.0 local RDNA4 service/auth/restart verified. Qwen4 IQ4R and Gemma 4 12B configured in an exclusive Radiance group. Owner confirmed 0.9.106-nas matching hashes; Gemma answered ordinary chat with Foundations/Dungeon and streamed with reasoning Off. Low intentionally remains final-only. Qwen load failed under the current VRAM budget; recheck after hardware link recovery. Proposed 0.9.107: host-approved model list (`MIKAN_LOCAL_INFERENCE_MODELS`), persistent manual composer/settings selection, unchanged URL/key/privacy lock, selected-model usage accounting. 23 focused synthetic tests passed (including HTTP switch/history/busy and existing cancellation); CI/live two-model verification pending. Configure the allowlist on the NAS once, then select without service restart. No fallback, Hindsight migration or retrieval redesign.

## Creative writing / local agent

Directed sync #188 verified: 145 active, 262 paused retained; all-workspace sync exceeded the block guard. 

0.9.97–98 (#190–191) live: ordered complete chapter retrieval succeeded; inconsistent scene labels caused false completeness, then invalid ID/scope and serialized tool syntax caused failed prose recovery. 

#192 merged: turn-local references, bounded corrective calls, strict read-only tool recovery through ordinary validation. 256 synthetic tests passed; live replay pending. [Tracking](https://trello.com/c/N6GxkJoj).

## Obsidian first

Dec 29 · #198 baseline 12 turns/16 calls/192.63s, four missed fact reads; #199 live 22 calls/252.38s, all 97 titles, improved recall and complete Notion page. [#200](https://github.com/capnolithyl/AI-Desktop-Companion/pull/200) live 0.9.104 matching hashes, 29 targeted tests. Same pack both modes 12/12 completed: isolated 254.17s/23 calls/67.8% input cached, shared 161.97s/16 calls/68.1% cached. Shared skipped two required reads, hallucinated one fact and falsely claimed memory capture; correction/hardware/proposal succeeded, no memory commits. Isolated retrieved complete Notion page but misselected public research tool; shared public search unavailable (run opt-in differed). Excluding three non-comparable turns: isolated 110.91s, shared 123.27s. No demonstrated efficiency gain; longer history and intermittent cache misses. Tone still uneven, directory intact. Owner parks model-specific retrieval tuning unless a reproducible production defect blocks use; preserve full notes and ordinary chat. #201–202 live 0.9.106 matching hashes: per-run reasoning selector and shared native select styling. Compare identical packs Off vs Low with the same permissions. No private reports committed. `nas/companion-agent.mjs`, `nas/dungeon-files.mjs`, [Lab](https://trello.com/c/YPCt3BuU), [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Recall gave mixed evidence, ~7.5–9.7s and one timeout. Preserve owner-text privacy boundary.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

#181 sync verified. Atlas #182–184 shipped; latest controls need live check.

