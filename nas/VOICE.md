# Pocket Mikan: speech output preview

First milestone is **typed messages → local character voice**, with no
microphone, speech recognition, avatar changes, cloud TTS, or persona changes.
The browser opt-in is per-device (off by default); new completed replies are
spoken only while the tab is visible. Tool previews may be replaced and never
enter speech. History/reconnect never auto-replays. Mute, new turns, lock,
chat switches and hidden tabs stop queued speech.

The phrase segmenter comes from [Uvi](https://github.com/uviapp/uvi/blob/main/src/main/agent/text-chunker.ts)
(MIT; full copyright/license retained in the copied file). Existing Mikan speech
sanitization removes markup/code/URLs. The browser synthesizes one phrase ahead
of playback, with max 8,000 characters per reply; full chat text remains intact.
This first version plays a bounded WAV phrase at a time after the verified reply,
not waveform-level live streaming or speculative speech during tool calls.
Uvi's audio session/queue design informs cancellation; no Uvi avatars or voices
are incorporated. No browser/system voice fallback.

## Owner setup on Mikan OS

Use the existing authorized Mikan reference WAV (the earlier generated Mikan
voice sample or a newly approved synthetic character voice). Pocket uses the
reference to keep her voice consistent. Do not copy voice recordings or tokens
into the repository. If the earlier Windows sample is not available, select or
create a reference before describing the voice as Mikan. The model requires
owner-approved access to the official voice-cloning weights if applicable.

After installing a build containing this feature, on the PC:
```sh
cd ~/Projects/AI-Desktop-Companion
# Checkout the approved voice feature/release first.
bash tools/tts/install-pocket-linux.sh
mkdir -p -m 700 ~/.config/mikan-voice
umask 077
test -e ~/.config/mikan-voice/relay-token || openssl rand -hex 32 > ~/.config/mikan-voice/relay-token
chmod 600 ~/.config/mikan-voice/relay-token
# Replace the reference with the actual owner-approved local WAV.
python3 tools/tts/pocket_relay.py --bind "$(tailscale ip -4)" \
  --token-file ~/.config/mikan-voice/relay-token \
  --pocket-bin ~/.local/opt/mikan-pocket-tts-4.0.1/pocket-tts \
  --reference ~/.config/mikan-voice/mikan-reference.wav
```

Installer uses the official pinned Linux x64 Pocket TTS release artifact and
its published SHA-256. It downloads only the CPU executable; official model
access/download happens at launch. [Pocket TTS serve docs](https://github.com/kyutai-labs/pocket-tts/blob/main/docs/CLI%20Commands/serve.md).
If access is gated, complete the official account/license step yourself; do
not paste your Hugging Face token in chat. The relay refuses to start with an
absent reference or a pre-existing Pocket port (which might serve a different
voice). It starts Pocket bound only to loopback; the relay binds only the
Tailscale address, requires a separate random bearer token, and forwards only
bounded text to the fixed local /tts interface. No public port forwarding,
arbitrary voice URLs or voice uploads. CPU thread hints are set to two. Stop
with Ctrl+C; only the relay's own Pocket subprocess is terminated.

On Beholder, add to the existing private NAS .env (not in public Git):
```
MIKAN_TTS_RELAY_URL=http://<MIKAN_OS_TAILSCALE_IPV4>:8767
MIKAN_TTS_RELAY_TOKEN=<same private relay-token value>
```
Recreate the Mikan container using its existing deployment/update procedure
after merging and installing the new preview build. No other credentials or
provider config change. Keep token transfer private (SSH, not chat). If container routing needs Tailscale Serve, use a separately approved private HTTPS listener on a free port, not the existing Radiance route; bind the relay to loopback for that configuration. Both
variables must be present and the URL must be a private IPv4 origin or explicit HTTPS .ts.net origin; invalid
configuration disables voice without affecting text chat.

Pocket Mikan Control Center → Voice output: Test voice, then turn Voice on.
Alternatively toggle Voice from the chat composer. The test uses only a fixed
short line. If the PC relay goes offline or TTS fails, chat remains usable.
Disable by muting or removing both variables and recreating the container.

## Live acceptance

First validate current approved voice identity with the test button. Then
measure typed send → first visible token → first spoken phrase; compare baseline
Qwen throughput with CPU speech enabled. Test two successive messages, stop
during playback, mute, mobile background/reconnect, and a tool-heavy reply.
Check voice quality against owner preference; no actual Mikan voice is claimed
until the reference and genuine owner-side rendering are confirmed.

## Candidate verification (2026-12-31)

397/397 local NAS tests (seven focused voice tests), TypeScript and NAS build, deploy bundle includes voice module. Official Linux CPU binary checksum and CLI verified; in the cloud a real stock Alba utterance generated valid mono 24 kHz PCM WAV (3.24 s incl. padding). Isolated 390px Chromium against actual local Pocket voice server and Python relay, mock text provider, passed auth → voice opt-in → send → actual Web Audio buffer start → mute, no page errors. No claim that this stock voice is Mikan or that the owner's cloned voice or Fedora TTS performance is verified.
