# Beholder and Pocket Mikan checkpoint · 2026-12-31

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Voice output / reference

[#214](https://github.com/capnolithyl/AI-Desktop-Companion/pull/214) Pocket live; #215 reference controls; #216 OmniVoice, owner prefers 24 steps. #217 0.9.120 live (96615d0 matching builds), 37/37 at 24 steps Vulkan0; 206.33s audio/94.87s synthesis, 146.12 t/s Qwen final-only. Candidate 0.9.121 progressive voice on guarded Radiance Thinking Off, explicit opt-out; retractions cancel and final answer reconciles. Early diagnostic events link on save. 408 NAS/8 relay tests + mobile playback before mock model completion passed. Live overlap test pending; relay unchanged. Isolated RX9070 overlap 103.84 t/s; spare GPU/iGPU later. [Setup/results](VOICE.md) · [Tracking](https://trello.com/c/stRjK4fW).

## Experimental local Radiance

Radiance 2.14.0; reseat restored Gen4 x16. 32K; authenticated 20 GiB host pool/2 GiB headroom/4 GiB expert flex succeeds. #203 0.9.107-nas live, 00d8158 matching hashes; actual Qwen Lab verified. Gemma previously verified on 0.9.106; switch round-trip pending. [#204](https://github.com/capnolithyl/AI-Desktop-Companion/pull/204) 0.9.108 adds read-only selected-model residency from authenticated `/admin/fleet`, sanitized status, 4s visible polling, no load/unload. Indicator live 089c6fd; CI 357 passed. No fallback/Hindsight migration.

## Operation Sentinel

[#205](https://github.com/capnolithyl/AI-Desktop-Companion/pull/205) live 0.9.108-nas 089c6fd matching hashes; CI green. Owner verified reboot timer, reporting, `read_pc_health` (6.84s), healthy 32 GT/s ×16 at 100%. Receiver 5/5, Chromium 12/12 fault/dedup/dismissal/idle/recovery/staleness; isolated. [Test](https://github.com/capnolithyl/AI-Desktop-Companion/blob/test/operation-sentinel-browser/nas/test-sentinel-browser.mjs) · `nas/SENTINEL.md`.

## Coding Lab

[#207](https://github.com/capnolithyl/AI-Desktop-Companion/pull/207) verified budget/resume digest. Fibonacci test incomplete. [#208](https://github.com/capnolithyl/AI-Desktop-Companion/pull/208) 0.9.111 published; language-neutral instructions; live replay pending. [#209](https://github.com/capnolithyl/AI-Desktop-Companion/pull/209) 0.9.112 live, matching hashes (8e43236); groups projects/checkpoints with resume lineage and legacy reassignment. 376 tests passed; no worker change. `nas/CODING.md` · [Trello](https://trello.com/c/9xoZX4LV).

## Creative writing / local agent

Directed sync #188 verified; all-workspace sync exceeds guard.

#190–192 ordered retrieval and bounded corrective tool recovery merged. 0.9.112 log: skipped one read; correction succeeded. [#210](https://github.com/capnolithyl/AI-Desktop-Companion/pull/210) 0.9.113 live (5190f0c matching hashes), per-reply source receipts; 380 tests/build/mobile fixture passed. Owner reports better reading reliability; banter/voice fade after retrieval. [#211](https://github.com/capnolithyl/AI-Desktop-Companion/pull/211) 0.9.114 published; post-tool conversation/voice reminder; 381 tests passed, live comparison pending. [Tracking](https://trello.com/c/N6GxkJoj).

0.9.116 opt-in local rolling checkpoints (24k chars/2k tokens, latest two exchanges verbatim), transcript/receipts unchanged. Brain Lab prompt breakdown/export; 390 tests/build/mobile verified. Long-chat replay pending.

## Obsidian first

Dec 29 #198–200 benchmarked isolated/shared retrieval; shared missed reads/false capture claims. Preserve both modes, park model-specific tuning. #201–202 live 0.9.106: reasoning selector and native select. Qwen 0.9.107 Low isolated 12/12, 23 calls, 87.95s, 66.95% input cached, 141.4 weighted tok/s. Notion, correction, proposals and recall worked; one VRAM offload error. Public search disabled; no memory commits. [Lab](https://trello.com/c/YPCt3BuU), [Dungeon](https://trello.com/c/reHTeOm2).

## Parked Hindsight work

- Recall gave mixed evidence, ~7.5–9.7s and one timeout. Preserve owner-text privacy boundary.
- Verified offline restores of both banks. Ten uncertain items, two exact links, eight uncorroborated. Never replay blindly. Private owner capture off. Verify extraction destination before private learning.
- All 96 summary quotes matched, yet one inferred claim was wrong. Catalogue exclusion did not improve five vector ranks. Excluding summaries too helped. If revisiting, isolate summaries alone and trace reranking. [Recall](https://trello.com/c/crqdt3YR) · [Auditor](https://trello.com/c/4cjEB9xk).

## Pocket and Workshop

0.9.115 installed (858c06f matching hashes); mobile reconnect verified in Chromium/isolated NAS; physical phone test pending. [Tracking](https://trello.com/c/UJRhG2GD). #181 Workshop sync verified; Atlas #182–184 shipped.

