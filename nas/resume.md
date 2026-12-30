# Beholder and Pocket Mikan checkpoint · 2026-12-30

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Experimental local Radiance

Radiance 2.14.0; GPU reseat restored Gen4 x2→x16. Qwen direct castle benchmark ~50→94.95 tok/s, TTFT ~842→306 ms (not controlled). Exclusive fleet with Gemma 4 12B. Qwen preload rejected 14674 MiB vs 14256; flex/host pool increase alone insufficient. Explicit authenticated load with 20 GiB host pool, 2 GiB GPU headroom, 4 GiB expert flex floor succeeds. Enabled user service now disables preload and uses bounded authenticated post-start load; restart verified 83.8s, full 32K, 2.46 GiB free VRAM; reboot pending. #203 0.9.107-nas live, 00d8158 matching hashes; actual Qwen Lab verified. Gemma previously verified on 0.9.106; switch round-trip pending. [#204](https://github.com/capnolithyl/AI-Desktop-Companion/pull/204) 0.9.108 adds read-only selected-model residency from authenticated `/admin/fleet`, sanitized status, 4s visible polling, no load/unload. 22 focused synthetic tests and all 357 NAS CI tests passed; initial TypeScript visibility-narrowing error fixed, repeat build/merge/live UI pending. No fallback, Hindsight migration or retrieval redesign.

## Operation Sentinel

[Draft #205](https://github.com/capnolithyl/AI-Desktop-Companion/pull/205): Fedora collector owner-verified including reboot; private authenticated receiver, persistent fault/recovery, local-only tool and browser notices staged. Five SQLite tests and fixture HTTP passed. CI pending; merge-only approval, hold until auto-update paused. Token/live verification pending. See `nas/SENTINEL.md`.

## Creative writing / local agent

Directed sync #188 verified: 145 active, 262 paused retained; all-workspace sync exceeded the block guard. 

0.9.97–98 (#190–191) live: ordered complete chapter retrieval succeeded; inconsistent scene labels caused false completeness, then invalid ID/scope and serialized tool syntax caused failed prose recovery. 

#192 merged: turn-local references, bounded corrective calls, strict read-only tool recovery through ordinary validation. 256 synthetic tests passed; live replay pending. [Tracking](https://trello.com/c/N6GxkJoj).

## Obsidian first

Dec 29 #198 baseline 192.63s/16 calls, #199 252.38s/22 calls improved recall. #200 isolated 254.17s/23 calls/67.8% cached vs shared 161.97s/16 calls/68.1%; shared missed reads, hallucinated and falsely claimed capture; comparable nine turns 110.91s isolated vs 123.27s shared. Preserve directory and both modes. Owner parks model-specific retrieval tuning unless a reproducible production defect blocks use; preserve full notes and ordinary chat. #201–202 live 0.9.106 matching hashes: per-run reasoning selector and shared native select styling. 0.9.107 Qwen Low isolated 12/12 completed, 23 calls, 87.95s wall/87.53s turn sum, 24.0s prefill, 51.1s generation, 66.95% input cached, 141.4 weighted tok/s. Complete cached Notion chapter confirmed; correction, proposal (one intercepted) and recall generally worked; VRAM follow-up incorrectly claimed no offload. Public web unavailable (private search not enabled); not a matched speed/accuracy comparison. No memory commits, no private reports committed. `nas/companion-agent.mjs`, `nas/dungeon-files.mjs`, [Lab](https://trello.com/c/YPCt3BuU), [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Recall gave mixed evidence, ~7.5–9.7s and one timeout. Preserve owner-text privacy boundary.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

#181 sync verified. Atlas #182–184 shipped; latest controls need live check.

