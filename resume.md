# Mikan master checkpoint · 2026-12-30

Read [AGENTS.md](AGENTS.md) and the checkpoint for the component you are continuing. This index tracks shared priorities and dependencies. Each component keeps its own verified state, failures and next steps.

| Component | Checkpoint |
| --- | --- |
| Beholder, Pocket Mikan, Brain Lab and Hindsight | [nas/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md) |
| Android launcher | [launcher/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md) |
| Windows desktop companion | [desktop-resume.md](desktop-resume.md) |
| Mikan OS and KDE widgets | Private assets repo checkpoint linked in Trello |
| Chronomancer | Private scheduler repo checkpoint linked in Trello |
| Bloodorange (planning) | Private component checkpoint linked in Trello |

## Shared priorities and dependencies

- Radiance 2.14.0: 0.9.106-nas live, matching hashes. Gemma 4 12B and Qwen4 IQ4R configured on one exclusive fleet. Gemma ordinary chat/Dungeon retrieval and Off streaming verified; Low remains final-only. Qwen load must be rechecked (VRAM budget). [#203](https://github.com/capnolithyl/AI-Desktop-Companion/pull/203) merged 0.9.107 host-approved model switching with persistent selection and private endpoint lock, 23 focused synthetic tests passed; owner approved and full PR CI passed; release publication/live deployment pending. Configure `MIKAN_LOCAL_INFERENCE_MODELS` on NAS once, then verify both models in ordinary chat. Retain Strata rollback, no automatic fallback/Hindsight migration. Preserve retrieval and compare reasoning settings only when useful; see NAS checkpoint.

- Bloodorange: independent experimental Blood companion rewrite. Shared web companion, separate settings, local-first replaceable inference, Markdown-first memory and model-driven recall. Preserve character/chat, manual model selection, approved fallback, device revocation, Beholder history, owner-approved memory writes and readable Brain Lab diagnostics. Voice deferred; SearXNG/GitHub App and Actions auto-install preferred. See private roadmap/checkpoint for detailed requirements and milestones; no existing runtime migration.

- Directed Notion sync #188 verified. #192 adds bounded corrective tool calls and local protocol recovery; live replay unverified. Preserve caches and privacy.
- Obsidian-first baseline and directory replay complete. Keep Foundations, original approved Markdown, current conversation and paused long-term learning. Compare identical Brain Lab pack after changes; do not sacrifice recall coverage or add keyword routing. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Launcher: v1.23.1 on PR #117; owner confirmed unified All / Apps / Google search works, overlay edge spacing corrected. Build 125 CI passed; build 126 CI and corrected layout validation pending. [Launcher checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Web Tile 0.1.0 reboot/login, 0.3.1 two profiles, 0.4.0 desktop assignment and 0.5.0 workspace update owner-confirmed. Draft PR #8 0.5.1 044747e new-tab fix owner-confirmed; DM startup displacement confirmed restore-only; desktop switching does not recover; no placement exception in journal. Temporary grid trace pending. Messenger pending; see private checkpoint.
- Operation Sentinel: independent Fedora PCIe collector/Beholder receiver. [Draft PR #9](https://github.com/capnolithyl/mikan-os-assets/pull/9), [Trello](https://trello.com/c/MXBElHBe). Eight fixture/loopback tests passed; confirm live baseline, approve deployment, then integrate browser tools/notifications. Not installed.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
