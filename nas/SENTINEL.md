# Operation Sentinel — Beholder integration

Reuses the existing private Tailscale HTTPS Mikan endpoint and managed image; no new port, container, external service or changes to Tailscale Serve. Verify Serve is private (not Funnel) and the existing container port is loopback-only. Client uses the existing Fedora service, with a dedicated 64-character lowercase hex secret. The receiver accepts POST /v1/reports only; the secret grants no read or other access. Owner-authenticated GET /api/sentinel returns status. No token reaches browser JS or models. Local Foundation chat may select the read_pc_health tool under host-pinned local inference. No cloud tool access. Browser polls every 15 seconds while authenticated; the last incident/recovery notice persists until dismissed, including after reopening or reload. Dismissal is per browser profile; no OS push when browser is closed. Idle, unknown or suspect samples cannot clear an incident. Older observations are history; age >180s is stale. The latest report, last confirmed healthy observation, latest incident/recovery and up to 1440 reports are transactional in the existing NAS SQLite database. The normal updater write gate applies.

## Approval-gated rollout

Do not use an old manual source bundle. After the reviewed release is installed through the existing managed updater, verify its version and build hashes first. Check on Beholder:
```sh
sudo tailscale serve status
sudo docker ps --format '{{.Names}} {{.Ports}}'
```
If the existing private HTTPS URL is not available, stop rather than publishing a service. Use the actual container name below. On Fedora, generate a private collector token such that it is never pasted into chat or Git:
```sh
umask 077
test -e ~/.config/mikan-sentinel/token || python3 -c 'import secrets;print(secrets.token_hex(32))' > ~/.config/mikan-sentinel/token
```
Privately transfer this file to Beholder via an existing trusted NAS file transfer or SSH connection. Do not display it. From the NAS host, copy the transferred token into the running container as its normal user, using stdin (replace CONTAINER and PATH with real values; this refuses overwriting an existing token):
```sh
sudo docker exec -i --user node CONTAINER node -e 'const fs=require("fs");const t=fs.readFileSync(0,"utf8").trim();if(!/^[0-9a-f]{64}$/.test(t))process.exit(2);fs.writeFileSync("/data/.sentinel-token",t+"\n",{mode:0o600,flag:"wx"})' < PATH
```
This enables the receiver without restarting the running NAS service. Remove the temporary NAS transfer copy afterward. For a non-default database path, place the token beside the configured DB; the standard deployment uses /data.

On Fedora, update the existing config without changing the approved baseline. Substitute the actual private Tailscale HTTPS base URL (no trailing slash), not a public URL:
```sh
python3 - 'https://PRIVATE-HOST.TAILNET.ts.net' <<'PY'
import json, os, pathlib, sys, tempfile
p=pathlib.Path.home()/".config/mikan-sentinel/config.json"
c=json.loads(p.read_text())
c["endpoint"]=sys.argv[1].rstrip("/")+"/v1/reports"
c["token_file"]=str(p.parent/"token")
fd,tmp=tempfile.mkstemp(dir=p.parent)
with os.fdopen(fd,"w") as f: json.dump(c,f,indent=2)
os.replace(tmp,p)
PY
systemctl --user start mikan-sentinel.service
journalctl --user -u mikan-sentinel.service -n 10 --no-pager
```
Confirm the queue drains and the owner-authenticated browser GET /api/sentinel reports a fresh sample (use browser developer tools on the existing authenticated web app, do not export key or raw report to Git). Ask Mikan about the current PCIe link while using the approved local model; inspect ordinary tool execution. Run actual load normally, never unseat a GPU to simulate faults. Use disposable test DBs to exercise degraded/recovery scenarios. Verify no collector credential can read status and that Beholder continues receiving while inference is stopped.

Rollback: remove endpoint/token_file from Fedora config (keep baseline and timer), then remove or rename the NAS token file from inside the data mount to disable new reports. Preserve DB/history and private backups. No public endpoint or automatic corrective actions.
