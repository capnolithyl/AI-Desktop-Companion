# Coding Lab (experimental, opt-in)

The companion's Control Center coordinates one local Radiance agent task at a time. It uses native tool calls and does not load personal memory or cloud providers. Model commands run on the inference workstation, not Beholder, inside a fresh rootless Podman container with no network, host volumes, GPU devices or credentials. The owner selects a per-experiment budget in Coding Lab (default 48 model iterations and 15 minutes, allowed 1–120 steps and 1–30 whole minutes). The 60-second per-command limit remains fixed. The worker independently expires containers based on the requested wall budget. Automatic recovery snapshots run after commands and before normal cleanup, including exhausted budgets. They are bounded to 24 UTF-8 files and 64 KiB, skip symlinks, binaries, hidden and common build directories, and warn about incomplete snapshots. Cancellation, command timeout or a lost worker may preserve only the last successful checkpoint. Explicit finish still submits the exact chosen artifact; only that reviewed artifact can be published. Source checkpoints and progress are persisted in the existing NAS database; a resumed task starts a fresh container with those exact files, not a running process or Git history. Coding Lab history is organized by named projects and individual run checkpoints, newest checkpoint first. New runs may start fresh within a project or resume a specific saved source; resumed jobs inherit project identity and retain the parent checkpoint ID. Legacy results without project metadata group only by identical original task text. Use Organize checkpoint to move existing runs into a named project without changing any source, hash, or event history. The activity panel displays actual backend phase, current step, elapsed time, last update and saved file count. Stop releases the shared inference slot after cleanup. Shell pipeline failures propagate via Bash pipefail. Container isolation is defense-in-depth, not a VM; do not use this for hostile third-party programs.

## Workstation setup (manual, owner only)

Existing installs must update both `coding-contract.mjs` and `coding-worker/worker.mjs` together and restart the user worker while idle before updating Beholder. Protocol 2 is required; older workers are rejected before a workspace starts. No regeneration of the worker key or rebuilding the existing verified image is needed for this update.


Use Node 24+, rootless Podman with working cgroups v2/SELinux, and a verified Linux Blood release containing the binary and its matching std-store. Never mount an existing development tree or credentials. Review your rootless Podman configuration for default volumes/devices/hooks; use a dedicated worker account if those cannot be removed. The worker requires an empty rootless mounts.conf (create only if it does not exist; never overwrite existing configuration).

From the companion checkout on the workstation:

```sh
mkdir -p ~/.config/containers
test -e ~/.config/containers/mounts.conf || touch ~/.config/containers/mounts.conf
# Stage ONLY the verified Blood release's blood executable and std-store directory.
BLOOD_RELEASE=/absolute/path/to/verified/extracted/blood-release
ctx=$(mktemp -d)
mkdir "$ctx/blood"
cp nas/coding-worker/Containerfile "$ctx/"
cp -a "$BLOOD_RELEASE/blood" "$BLOOD_RELEASE/std-store" "$ctx/blood/"
podman build -t localhost/mikan-coding:local "$ctx"
rm -rf "$ctx"
# The next command must actually pass before enabling the worker.
IMAGE=$(podman image inspect localhost/mikan-coding:local --format '{{.Id}}')
export MIKAN_CODING_IMAGE="sha256:${IMAGE#sha256:}"
node nas/coding-worker/self-test.mjs
```

If a command fails, stop and inspect the runtime/toolchain; do not weaken isolation to make it pass. The checked image supplies Blood, its built-in docs, Clang, Git, Python and ordinary command-line tools. Keep image ID immutable.

```sh
install -d -m 700 ~/.config/mikan-coding ~/.local/share/mikan-coding/coding-worker ~/.config/systemd/user
install -m 600 nas/coding-contract.mjs ~/.local/share/mikan-coding/
install -m 600 nas/coding-worker/worker.mjs ~/.local/share/mikan-coding/coding-worker/
install -m 644 nas/coding-worker/mikan-coding-worker.service ~/.config/systemd/user/
# Do not regenerate an existing key silently.
(umask 077; set -C; printf 'MIKAN_CODING_IMAGE=%s\nMIKAN_CODING_WORKER_KEY=%s\n' "$MIKAN_CODING_IMAGE" "$(openssl rand -hex 32)" > ~/.config/mikan-coding/worker.env)
systemctl --user daemon-reload
systemctl --user enable --now mikan-coding-worker
```

Worker listens on loopback port 8177 and requires the dedicated bearer on every request. Expose it only through a private Tailscale HTTPS Serve route, with access restricted to Beholder by tailnet policy. Inspect existing Serve configuration and choose an unused HTTPS port; never enable Funnel or publish the worker to the internet. See https://tailscale.com/kb/1312/serve and https://docs.podman.io/en/latest/markdown/podman-run.1.html. Do not expose a Podman socket.

## NAS configuration

Set in the existing private deployment environment (not Git):

```dotenv
MIKAN_CODING_WORKER_URL=https://workstation.example.ts.net:9443/
MIKAN_CODING_WORKER_KEY=dedicated-worker-key
```

Copy the actual key privately; restart the NAS service using its ordinary deployment workflow. Without config the feature is disabled. The example origin is a placeholder.

### Optional GitHub publishing

Create a separate initialized **private** repository named `mikan-coding-sandbox`. Install a dedicated GitHub App only there, granting repository metadata read, contents write and pull requests write. Disable Actions and other execution/deployment integrations on the experiment repo. Do not reuse the companion's App or personal token. Keep the App PEM readable only by the NAS process in the private persistent data mount. Configure:

```dotenv
MIKAN_CODING_GITHUB_REPO=owner/mikan-coding-sandbox
MIKAN_CODING_GITHUB_APP_ID=123
MIKAN_CODING_GITHUB_INSTALLATION_ID=456
MIKAN_CODING_GITHUB_KEY_FILE=/data/private/coding-app.pem
```

The model receives neither credentials nor publication tools. After reviewing the exact saved source in the UI, the owner explicitly approves its digest. The NAS obtains a narrowed installation token, writes the files under experiments/<task UUID>/ on a fresh branch, and creates one draft PR. No merge, main-branch write, cloud inference, automatic publication, arbitrary repository access or deployment. A failed/uncertain publication is not automatically retried. Inspect GitHub first.

Start with a small Blood CLI example with tests. Force a short step budget on a disposable file-writing run, verify saved files and digest after cleanup, then continue from that checkpoint with a larger budget. Verify the transcript, source export, stop, restart/continue and approval flow before larger experiments. The Node tests exercise the coordinator and worker command construction with simulated execution; the real workstation self-test and end-to-end model run are separate acceptance steps.

## Verification checkpoint

0.9.109 (#206): real Fedora 45 rootless Podman/Blood 0.0.25 self-test passed; live NAS Qwen completed a Fibonacci CLI in 95 seconds with 4/4 tests and zero lint. The 24-step termination destroyed the unsaved workspace. The model weakened the overflowing Fibonacci test, and shell pipelines masked some failed exit codes. The 0.9.110 candidate adds automatic recovery, configurable budgets, status and pipefail; local focused tests passed. Existing worker was verified with Fedora 45, python3, normalized image ID and a 128 MiB per-file limit; these fixes are now in source. Real updated worker, new NAS deployment and private App publishing remain unverified. Retest the original overflow requirement without weakening tests.

Live 0.9.110 (#207): owner verified browser/server hashes and updated worker; forced two-step run saved the file after workspace cleanup, then a fresh resumed run returned the identical digest. Real Fibonacci run correctly printed fib(93), trapped on fib(94) (exit 101), but never tested its final assertions. The follow-up reproduced the incorrect fib(92) assertion yet exhausted 12 steps on documentation without editing. 0.9.111 candidate removes the mandatory Blood-specific system/tool instructions; use package AGENTS.md and documentation only as needed. Test the identical resumed task before making further changes. No worker change required.

0.9.112 candidate: named projects, ordered checkpoint selectors for review and continuation, and explicit legacy reassignment. No worker change or database schema migration; all 376 NAS tests (15 Coding Lab tests), NAS build, and isolated Chromium mobile UI interaction with fixture responses passed. Live device verification pending.
