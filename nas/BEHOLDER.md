# Beholder host health (phase 1)

Preview-only development. No new service, container capabilities, host mounts or DSM admin credentials. Existing scoped GET /api/beholder/stats retains its schema and adds optional host data, which is stale after 150 seconds. Kernel/data metrics retain their previous scope. The host collector is a one-shot Python 3 standard-library script; no DSM package changes required if Python 3 already exists.

## SSH smoke test

On DSM, confirm python3 exists (do not install packages or change permissions blindly). Copy collect-beholder.py from this branch or the deployment bundle to a trusted host directory. Run `python3 /path/collect-beholder.py` as the existing SSH user and inspect output. The optional `--docker` flag requires existing Docker access; never grant Docker access to the Mikan container. Do not run code from a container-writable folder as root.

After confirming the current Mikan host data path (historically /volume1/docker/mikan/nas/data) and that the selected collector user can write there, run:

```sh
python3 /path/collect-beholder.py --output /volume1/docker/mikan/nas/data/beholder-health.json
```

Optionally add --docker if already permitted. The snapshot includes only numeric metrics and allowlisted labels/status; keep the existing data directory private. Verify container can read the resulting file and the API reports host.sampledAt. Schedule the same command every minute via an existing trusted scheduler/DSM Task Scheduler or SSH-managed scheduling after validating ownership and persistence on DSM. No automatic scheduler installation or changes to managed updater. An unavailable collector is null, not healthy. If data is restored from backup, the old timestamp remains stale.

Current scope: CPU, memory, swap, uptime, mounted volumes, Linux md RAID, optional Docker inventory. SMART temperatures/disk health, network counters and DSM-specific package health are phase 2, pending actual disk/tool inventory and permission review. RAID state describes md arrays, not complete Synology storage-pool health. No service restarts or disk tests.

## 0.9.80 NAS compatibility correction

On older DSM kernels without MemAvailable, both the host collector and container kernel fallback estimate available memory from MemFree + Buffers + Cached + SReclaimable - Shmem, bounded to total RAM. This is an approximation, not the kernel's MemAvailable calculation; the API marks it estimated. Incomplete input remains null. Refresh the trusted host copy of the collector after deploying the matching preview image. Existing scheduling, authentication and snapshot schema are unchanged.

## 0.9.81 Docker inventory correction

DSM host uses an explicit executable search including /usr/local/bin/docker instead of relying on sudo/scheduler PATH. Request only name, state and status using tab-separated Go template output, avoiding the full JSON row and image size calculation. Timeout 15 seconds; failures report a safe diagnostic on stderr and leave containers null, never an invented empty or healthy list. Refresh the root-owned host copy after updating preview. No new privileges or schedule changes.

## 0.9.82 SMART and network

Existing scheduled command remains unchanged. Physical SATA disks are discovered on the host (up to four); legacy smartctl text with SAT first and auto fallback; read-only -H -A with best-effort -n standby,3 to avoid waking sleeping drives (hardware support varies). No tests or repairs. SMART sampled every five minutes from the prior bounded snapshot; age independent of host metrics, stale after seven minutes. Unknown fields stay null; pending/reallocated/uncorrectable sectors raise a warning even when SMART passes. Network is a one-second sample per physical interface, not an internet speed test or aggregate; bridge/VPN traffic is not separately summed. Copy updated root-owned collector from trusted preview image; verify schedule and actual hardware output. No credentials, IP addresses or serial numbers returned.

## 0.9.83 DSM SMART argument correction

Owner confirmed Synology smartctl 6.5 rejects `-n standby,3` with exit status 1 and explicitly accepts `standby`. Use plain `-n standby` in both SAT and auto queries, retain standby detection from command output, never retry a sleeping disk without standby protection. Invalidate pre-fix SMART cache using an internal probe revision so the first scheduled run after replacing the collector retries immediately. Actual supported command output and hardware standby behavior still require live validation. No schedule or API schema changes.

## 0.9.84 DSM volume descriptions

Owner verified the exact read-only SYNO.Core.Storage.Volume list command with version=1 limit=-1 offset=0 location=internal on DSM 7.2.1. The existing host collector queries it with a four-second timeout, joins optional bounded plain-text descriptions by volume_path to the existing mounted filesystem readings, and never persists the raw DSM response. Failure or missing descriptions leaves mount paths and usage intact. The scoped API adds optional description to each volume; schema, credentials, collector schedule and permissions are unchanged. Refresh the root-owned host collector after deploying the matching image. Both client updates are needed for display. No storage configuration changes.
