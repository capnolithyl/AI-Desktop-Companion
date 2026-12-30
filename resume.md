# Mikan master checkpoint · 2026-12-29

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

- Radiance 2.14.0: #193–198 live; auth/cache/cancellation verified. 0.9.102-nas 44a1f0b, matching backend hashes; owner confirms retained partial replies, scroll and font. Brain Lab baseline 12 turns/16 calls, 193s (137s prefill), four missed Dungeon reads, Notion source misselection. [#199](https://github.com/capnolithyl/AI-Desktop-Companion/pull/199) open (0.9.103): stable private filename directory, improved model-led retrieval guidance, 28 targeted tests passed; CI/deploy/replay pending. Existing source notes confirmed in repository, mounted sync unverified. Strata rollback retained; IPv6 audit pending; no fallback/Hindsight migration.

- Bloodorange: independent experimental Blood companion rewrite. Shared web companion, separate settings, local-first replaceable inference, Markdown-first memory and model-driven recall. Preserve character/chat, manual model selection, approved fallback, device revocation, Beholder history, owner-approved memory writes and readable Brain Lab diagnostics. Voice deferred; SearXNG/GitHub App and Actions auto-install preferred. See private roadmap/checkpoint for detailed requirements and milestones; no existing runtime migration.

- Directed Notion sync #188 verified: 145 active pages, 262 paused retained. Strata MTP off after AMDGPU reset; cause unconfirmed. 0.9.98 (#191) live, full ordered chapter read succeeded; later turn hit invalid document ID/scope and serialized tool syntax, then failed prose recovery. [#192](https://github.com/capnolithyl/AI-Desktop-Companion/pull/192) merged into preview as 0.9.99: short turn-local document references, distinct errors, bounded corrective tool calls and strict local read-only protocol recovery. 256 local NAS/Notion/Dungeon tests passed. Live version/replay not independently verified. Preserve caches and privacy; no manuscript content in public GitHub.
- Obsidian-first baseline complete on 0.9.102. Keep Foundations, original approved Markdown, current conversation and paused long-term learning. Compare identical Brain Lab pack after changes; do not sacrifice recall coverage or add keyword routing. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Launcher: v1.23.1 on PR #117; owner confirmed unified All / Apps / Google search works, overlay edge spacing corrected. Build 125 CI passed; build 126 CI and corrected layout validation pending. [Launcher checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Messenger notification widget packaged; actual Plasma/Discord validation is next. It is standalone and has no Beholder or inference dependency. See the private OS checkpoint and Linux board.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
