# Mikan master checkpoint · 2026-12-28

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

- Bloodorange: companion-only experimental Blood rewrite. Owner settled scope, single shared web companion/separate settings, local-first replaceable inference and minimal Markdown-first memory. Existing ecosystem remains independent. Initial memory roadmap favors model-driven recall in the ordinary chat path; evaluate missed recall with the actual local model before adding complexity. Dashboard/Brain Lab requirements now include searchable settings, readable diagnostics plus JSON, deterministic optional action checks and owner-approved memory writes. Keep existing character/chat, manual model selection with authorized availability fallback, Beholder history and revocable devices; voice deferred, reminders via normal GitHub. Feature-complete usable 1.0 with reasonable model reliability. SearXNG/GitHub App preferred, GitHub Actions auto-install. Continue feasibility/details; evaluate feasibility before implementation; no runtime changes or migrations. Existing priorities intact; see private roadmap/checkpoint.

- Directed Notion sync #188 verified: 145 active pages, 262 paused retained. Strata MTP off after AMDGPU reset; cause unconfirmed. 0.9.98 (#191) live, full ordered chapter read succeeded; later turn hit invalid document ID/scope and serialized tool syntax, then failed prose recovery. [#192](https://github.com/capnolithyl/AI-Desktop-Companion/pull/192) proposes 0.9.99: short turn-local document references, distinct errors, bounded corrective tool calls and strict local read-only protocol recovery. 256 local NAS/Notion/Dungeon tests passed. CI, owner-approved merge/deploy and live replay pending. [Proposed NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/fix/local-tool-protocol-recovery/nas/resume.md). Preserve caches and privacy; no manuscript content in public GitHub.
- Baseline Mikan with Obsidian first. Beholder 0.9.92-nas verified in the live UI. Keep personality, Foundations and current chat. Use original approved Markdown, pause conversational memory and learning, and preserve both banks. After install run the 10 Brain Lab scenarios. Measure note selection, answer quality, latency and cost in calls and tokens before deciding whether Hindsight adds value. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Launcher: v1.22.2 Entrance on PR #117; black home, six quick apps, weather/calendar, optional notification count, search/drawer and swipe-up without entry hint/button. Build 123 CI/publish passed; build 124 CI and phone verification pending. [Launcher checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Messenger notification widget packaged; actual Plasma/Discord validation is next. It is standalone and has no Beholder or inference dependency. See the private OS checkpoint and Linux board.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
