# Mikan Launcher checkpoint · 2026-12-17

[Master checkpoint](https://github.com/capnolithyl/AI-Desktop-Companion/blob/main/resume.md)

## Workshop Tasks and Ideas

Launcher v1.21.0 (121) adds Tasks and Ideas tabs on [PR #117](https://github.com/capnolithyl/AI-Desktop-Companion/pull/117) at `abe6605`. Beholder 0.9.88 is in [PR #181](https://github.com/capnolithyl/AI-Desktop-Companion/pull/181) at `a382a11`, targeting preview. Five focused Workshop tests passed locally. [APK CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50207884360) and [NAS smoke CI](https://github.com/capnolithyl/AI-Desktop-Companion/actions/runs/50207913895) passed. [Signed build 121](https://github.com/capnolithyl/AI-Desktop-Companion/releases/tag/launcher-build-121) is published. Backend PR is open and live device sync is unverified. Previous backend PR #180 merged. The last owner-verified Beholder install is still 0.9.86.

Both tabs keep the current Inbox/project folder, refresh through the same scoped endpoint each minute while visible, and cache the last good snapshot. Tasks are explicit `*.task.md` files. Ideas are ordinary project or Inbox Markdown notes. Both navigate to GitHub. Older snapshots still serve Tasks. To enable Ideas, deploy the NAS preview update, confirm the repo/token in Beholder's private environment, and install Launcher build 121. Verify same-folder tab switching, promoting an idea, and offline recovery on the phone. See `nas/workshop-tasks.mjs`, `nas/README.md`, and the [task card](https://trello.com/c/CkkuAZSP).

See [FEATURES.md](FEATURES.md) for earlier launcher work.
