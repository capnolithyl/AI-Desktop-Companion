# Beholder and Pocket Mikan checkpoint · 2026-12-30

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Experimental local Radiance

Radiance 2.14.0; GPU reseat restored Gen4 x2→x16. Qwen direct castle benchmark ~50→94.95 tok/s, TTFT ~842→306 ms (not controlled). Exclusive fleet with Gemma 4 12B. Qwen preload rejected 14674 MiB vs 14256; flex/host pool increase alone insufficient. Explicit authenticated load with 20 GiB host pool, 2 GiB GPU headroom, 4 GiB expert flex floor succeeds. Enabled user service now disables preload and uses bounded authenticated post-start load; restart verified 83.8s, full 32K, 2.46 GiB free VRAM; reboot pending. #203 0.9.107-nas live, 00d8158 matching hashes; actual Qwen Lab verified. Gemma previously verified on 0.9.106; switch round-trip pending. [#204](https://github.com/capnolithyl/AI-Desktop-Companion/pull/204) 0.9.108 adds read-only selected-model residency from authenticated `/admin/fleet`, sanitized status, 4s visible polling, no load/unload. 22 focused tests and 357 NAS CI tests passed; initial TS visibility error fixed. Owner-confirmed indicator live in 089c6fd. No fallback, Hindsight migration or retrieval redesign.

## Operation Sentinel

[#205](https://github.com/capnolithyl/AI-Desktop-Companion/pull/205) live 0.9.108-nas 089c6fd matching hashes; CI green. Owner verified Fedora reboot timer, authenticated reporting, `read_pc_health` (6.84s), local healthy 32 GT/s ×16 at 100%. Receiver 5/5, fixture HTTP and exact-source Chromium 12/12 passed: fault/dedup/dismissal/idle/recovery/staleness, real 15s poll, no inference/production writes. [Test](https://github.com/capnolithyl/AI-Desktop-Companion/blob/test/operation-sentinel-browser/nas/test-sentinel-browser.mjs) · `nas/SENTINEL.md`.

## Coding Lab

[#206](https://github.com/capnolithyl/AI-Desktop-Companion/pull/206) merged 0.9.109; owner-confirmed NAS update. Six simulated tests passed. Real rootless Podman self-test passed on Fedora 45, Node 24, Blood 0.0.25: isolation, check/test/lint/build, snapshot and symlink rejection. Local fixes: Fedora 45 base (43 EOL), python3 instead of unavailable python3-core, normalize image ID sha256 prefix, raise per-file limit 16→128 MiB after exit 153; other limits unchanged. Persistent worker and private route verified by real NAS Qwen run: 95s, 24 steps, Fibonacci CLI executed, 4/4 tests, zero lint. Budget termination removed workspace; export files empty/digest null. Model weakened overflow test rather than fixing extra addition; shell pipelines masked failures. Prioritize source retention before cleanup, live activity indicator, configurable bounded budget/resume, meaningful exit statuses and final verification. Upstream setup fixes and optional private App publishing pending. See `nas/CODING.md` and [Trello](https://trello.com/c/9xoZX4LV).

## Creative writing / local agent

Directed sync #188 verified: 145 active, 262 paused retained; all-workspace sync exceeded the block guard. 

0.9.97–98 (#190–191) live: ordered complete chapter retrieval succeeded; inconsistent scene labels caused false completeness, then invalid ID/scope and serialized tool syntax caused failed prose recovery. 

#192 merged: turn-local references, bounded corrective calls, strict read-only tool recovery through ordinary validation. 256 synthetic tests passed; live replay pending. [Tracking](https://trello.com/c/N6GxkJoj).

## Obsidian first

Dec 29 #198 baseline 192.63s/16 calls; #199 252.38s/22 calls; #200 isolated 254.17s/23 calls vs shared 161.97s/16 calls (shared missed reads and falsely claimed capture). Preserve directory, full notes and both modes; park model-specific tuning. #201–202 live 0.9.106: reasoning selector and native select. Qwen 0.9.107 Low isolated 12/12, 23 calls, 87.95s, 66.95% input cached, 141.4 weighted tok/s. Complete Notion chapter, correction, intercepted proposal and recall generally worked; one VRAM offload error. Public search disabled; no memory commits. [Lab](https://trello.com/c/YPCt3BuU), [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Recall gave mixed evidence, ~7.5–9.7s and one timeout. Preserve owner-text privacy boundary.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Workshop backend

#181 sync verified. Atlas #182–184 shipped; latest controls need live check.

