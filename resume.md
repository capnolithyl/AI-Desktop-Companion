# Mikan master checkpoint · 2026-12-23

Read [AGENTS.md](AGENTS.md) and the checkpoint for the component you are continuing. This index tracks shared priorities and dependencies. Each component keeps its own verified state, failures and next steps.

| Component | Checkpoint |
| --- | --- |
| Beholder, Pocket Mikan, Brain Lab and Hindsight | [nas/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md) |
| Android launcher | [launcher/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md) |
| Windows desktop companion | [desktop-resume.md](desktop-resume.md) |
| Mikan OS and KDE widgets | Private assets repo checkpoint linked in Trello |
| Chronomancer | Private scheduler repo checkpoint linked in Trello |

## Shared priorities and dependencies

- Directed Notion sync #188 verified: 145 active pages, 262 paused retained (407 total). Strata MTP off after AMDGPU reset; cause unconfirmed. 0.9.97 (#190) live Brain Lab read approved prose, but later reads exposed false completeness on mixed scene labels and context pressure. [#191](https://github.com/capnolithyl/AI-Desktop-Companion/pull/191) proposes 0.9.98: generic ordered document ranges, outlines/linked pages, paginated search, context-aware local retrieval and strict manuscript coverage. 276 targeted tests passed; CI and owner-approved merge/deploy/live replay pending. See [proposed NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/fix/document-navigation-context-budget/nas/resume.md). Preserve caches and privacy; no manuscript content in public GitHub.
- Baseline Mikan with Obsidian first. Beholder 0.9.92-nas verified in the live UI. Keep personality, Foundations and current chat. Use original approved Markdown, pause conversational memory and learning, and preserve both banks. After install run the 10 Brain Lab scenarios. Measure note selection, answer quality, latency and cost in calls and tokens before deciding whether Hindsight adds value. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Messenger notification widget packaged; actual Plasma/Discord validation is next. It is standalone and has no Beholder or inference dependency. See the private OS checkpoint and Linux board.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
