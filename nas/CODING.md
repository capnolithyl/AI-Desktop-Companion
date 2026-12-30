# Coding Lab (experimental, opt-in)

The companion's Control Center coordinates one local Radiance agent task at a time. It uses native tool calls and does not load personal memory or cloud providers. Model commands run on the inference workstation, not Beholder, inside a fresh rootless Podman container with no network, host volumes, GPU devices or credentials. A task gets 24 model iterations, 15 minutes and 60 seconds per command. The worker also independently expires containers. Source checkpoints (24 UTF-8 files, 64 KiB total) and progress are persisted in the existing NAS database; a resumed task starts a fresh container with those exact files, not a running process or Git history. Stop releases the shared inference slot after cleanup. Container isolation is defense-in-depth, not a VM; do not use this for hostile third-party programs.

## Workstation setup (manual, owner only)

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
export MIKAN_CODING_IMAGE=$(podman image inspect localhost/mikan-coding:local --format '{{.Id}}')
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

Start with a small Blood CLI example with tests. Verify the transcript, source export, stop, restart/continue and approval flow before larger experiments. The Node tests exercise the coordinator and worker command construction with simulated execution; the real workstation self-test and end-to-end model run are separate acceptance steps.
