# Mikan master checkpoint · 2026-12-21

Read [AGENTS.md](AGENTS.md) and the checkpoint for the component you are continuing. This index tracks shared priorities and dependencies. Each component keeps its own verified state, failures and next steps.

| Component | Checkpoint |
| --- | --- |
| Beholder, Pocket Mikan, Brain Lab and Hindsight | [nas/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md) |
| Android launcher | [launcher/resume.md](https://github.com/capnolithyl/AI-Desktop-Companion/blob/feature/mikan-launcher-v01/launcher/resume.md) |
| Windows desktop companion | [desktop-resume.md](desktop-resume.md) |
| Mikan OS and KDE widgets | Private assets repo checkpoint linked in Trello |
| Chronomancer | Private scheduler repo checkpoint linked in Trello |

## Shared priorities and dependencies

- Baseline Mikan with Obsidian first. [PR #185](https://github.com/capnolithyl/AI-Desktop-Companion/pull/185) targets preview, 0.9.92-nas. Last verified live version is 0.9.91. Keep personality, Foundations and current chat. Use original approved Markdown, pause conversational memory and learning, and preserve both banks. After install run the 10 Brain Lab scenarios. Measure note selection, answer quality, latency and cost in calls and tokens before deciding whether Hindsight adds value. [NAS checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/preview/nas/resume.md).
- Workshop Ideas needs both the matching Launcher build and the Beholder API. Verify installation and phone sync using the two component checkpoints.
- Mikan OS: Messenger notification widget packaged; actual Plasma/Discord validation is next. It is standalone and has no Beholder or inference dependency. See the private OS checkpoint and Linux board.
- Keep Phylactery backup and recovery work independent. Use the Trello roadmap for current priorities.

Update the component you worked on. Refresh this index when shared priorities, links or dependencies change.
