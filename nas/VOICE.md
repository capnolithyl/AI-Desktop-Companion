# Pocket Mikan: speech output preview

First milestone is **typed messages → local character voice**, with no
microphone, speech recognition, avatar changes, cloud TTS, or persona changes.
The browser voice opt-in is per-device (off by default); new replies are
spoken only while the tab is visible. The original path (0.9.117–120) reads
completed replies. 0.9.121 adds guarded progressive speech (below).
History/reconnect never auto-replays. Mute, new turns, lock,
chat switches and hidden tabs stop queued speech.

The phrase segmenter comes from [Uvi](https://github.com/uviapp/uvi/blob/main/src/main/agent/text-chunker.ts)
(MIT; full copyright/license retained in the copied file). Existing Mikan speech
sanitization removes markup/code/URLs. The browser synthesizes one phrase ahead
of playback, with max 8,000 characters per reply; full chat text remains intact.
The original version plays a bounded WAV phrase at a time after the verified
reply, not waveform-level streaming.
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
Tailscale address, requires a separate random bearer token, and forwards
bounded speech text to the fixed local /tts interface. No public port forwarding,
arbitrary voice URLs. Reference management requires a newer relay and explicit owner action. CPU thread hints are set to two. Stop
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

## Reference management (0.9.118 candidate)

Control Center → Voice output → Voice reference shows the saved filename,
transcript, and Play saved reference. Upload a 3–30 second 16-bit PCM WAV
(up to 6 MiB, 8–48 kHz mono/stereo), optionally play the selected recording,
enter its exact transcript, and explicitly Save & activate voice. Pocket does
not require the transcript, but other local engines may. Editing the transcript
alone does not restart Pocket. Restore original voice returns to the original
operator-supplied WAV and its sidecar transcript. Reference/test playback is
explicit and does not require turning automatic speech on.

After installing 0.9.118, upgrade the existing Mikan OS relay (keep its unit,
binary, credentials and original WAV). If installed as documented during the
live 0.9.117 setup, download the approved release's
`tools/tts/pocket_relay.py` into `~/.config/mikan-voice/pocket_relay.py` and
restart `systemctl --user restart mikan-voice.service`. Before restarting,
optionally copy the authorized original transcript and filename sidecars to
`~/.config/mikan-voice/mikan-reference.txt` and
`~/.config/mikan-voice/mikan-reference-name.txt`, with mode 0600.
The existing reference argument remains unchanged; no NAS credentials or
configuration need to change. Older relays still speak but show a specific
upgrade-required message in reference settings.

The relay stores owner-approved metadata and managed WAVs in a private
`managed-references` directory adjacent to the original, never in Git,
conversations, memory or model prompts. A replacement launches a second
loopback-only Pocket process, verifies actual synthesis, then atomically
commits the active reference metadata and switches the relay. A failed
candidate leaves the old voice and its metadata unchanged. Restore original
never overwrites the initial file. Superseded managed recordings are removed
after successful activation, apart from the original. Explicit confirmation,
revision checks, bounded reads, WAV validation, fixed authenticated endpoints
and no arbitrary paths/URLs protect the operation. If the browser disconnects
while saving, reload Voice settings to confirm the actual active reference.

Live 0.9.117 acceptance: owner heard the original Mikan voice on Android and
confirmed automatic playback (roughly 1–2 seconds after the completed reply).
Occasional in-word synthesis artifacts remain intelligible. CPU tests of
NeuTTS Mini 1, Chatterbox Nano, KittenTTS2 (Python/native), MOSS-TTS-Nano and
LuxTTS favored Pocket for the owner's voice identity and latency. NeuTTS Mini
1 is worth reconsidering with a cleaner/shorter reference. Reasoning-on text
streaming remains separate. The original recording is never published.


## OmniVoice on-demand Vulkan engine (0.9.119 candidate)

The PC relay can optionally use the native CLI from
[omnivoice.cpp](https://github.com/ServeurpersoCom/omnivoice.cpp) and the
[Q8_0 backbone / F32 tokenizer](https://huggingface.co/Serveurperso/OmniVoice-GGUF).
Owner installed Fedora `glslc` and `spirv-headers-devel`, built with
`cmake -S . -B build -DGGML_VULKAN=ON -DCMAKE_BUILD_TYPE=Release`
and downloaded only the two model files. The model card's weights are
CC-BY-NC; use them only within their terms. Do not publish the owner's reference.
The sample tree is at `~/.local/share/mikan-voice-audition/omnivoice.cpp`;
the operator may move the entire installation to a dedicated private directory.

After updating NAS and the existing relay script, set the following in a user
service drop-in, then run `systemctl --user daemon-reload` and
`systemctl --user restart mikan-voice.service`. Keep the existing unit,
original WAV, Pocket binary and token intact.

```ini
[Service]
Environment=MIKAN_OMNIVOICE_DIR=%h/.local/share/mikan-voice-audition/omnivoice.cpp
```

Control Center → Voice output → Voice reference: select OmniVoice (Vulkan
GPU), choose integer synthesis steps 8–32 (default 16), and save. The relay
requires the exact reference transcript and tests synthesis before committing
the global selection or step change. Both engines use the same approved
reference; when OmniVoice is selected, an edited reference must pass its
synthesis test before activation. Pocket stays available as the CPU fallback,
and the browser displays a fallback receipt sourced from the actual relay.
OmniVoice uses the fixed local CLI/model paths, Vulkan0, a private one-shot
transcript file and bounded subprocess timeout. GPU allocations are released
after each synthesis; no service is exposed publicly, and no new NAS token or
external provider is needed. Legacy relay versions still support Pocket.
No streaming changes; only completed assistant replies are spoken.

### Owner hardware acceptance evidence (Dec 31 2026)
Original approved reference and fixed short prompt, RX 9070 (RADV GFX1201);
Vulkan0 confirmed for model and codec. 32 steps: 7.08s WAV / 3.206s synthesis /
4.56s elapsed, owner best yet. 16 steps: 7.08s / 1.450s / 2.23s, no noticeable
quality loss. 8 steps: 7.08s / 0.721s / 1.51s, rejected. Longer 16-step:
19.75s / 3.148s / 3.94s, exceptional emotion, clearer than Pocket with one
small glitch. Concurrent Radiance castle benchmark: baseline 400 tokens at
146.46 tok/s, 76ms TTFT, 2.818s elapsed. Concurrent 390 tokens at 103.84 tok/s,
40ms TTFT, 3.794s elapsed; OmniVoice 20.08s WAV in 4.03s. Difference in sampled
outputs makes this an approximate 29% throughput reduction, not a controlled
benchmark. Radiance was already running during auditions. Both succeeded.
CosyVoice.cpp 67d45fe Q8_0 and full ONNX frontend: 2.056s voice extraction,
7.038s cached-prompt elapsed, owner rejected the robotic voice.

Candidate verification: 401 NAS tests, eight Python relay tests (including
one-shot CLI fixture, validated step selection, synthesis failure rollback,
fallback, and persistence), TypeScript/NAS build, and mobile 390px Chromium
engine selection, 24-step persistence, invalid-step rejection, fallback receipt
and actual Web Audio playback against a simulated relay all passed. Production
GPU integration on Mikan OS and the updated NAS are still to be tested.


### Live 0.9.119 and 0.9.120 diagnostics
Owner confirmed 0.9.119 audio and selected 24 steps after 16 sounded breathless
in ordinary conversation. The isolated 16-step samples were not representative
of every reply. A future second GPU audition should preserve this setting;
owner has GTX 1650 Super and GTX 1070 and an i7-12700's currently disabled
UHD 770 iGPU. No BIOS, GPU or driver change has been made.

0.9.120 candidate: Current conversation log displays a per-reply TTS details disclosure, and the owner-authorized chat JSON export contains `ttsEvents`,
one bounded NAS-observed synthesis event per saved assistant reply and
zero-based speech chunk. Includes selected/reported engine, requested and
actual step count, configured backend ID, synthesis wall time (including CLI
startup/reference load), relay elapsed, NAS roundtrip elapsed, output PCM
audio duration, real-time factor (synthesis wall time / audio duration),
fallback reason and failed-attempt duration when provided, or bounded failure/
cancellation code. Older relays return audio and any actual engine receipt,
but detailed local timing is unavailable until upgraded. No inferred GPU or
playback success: synthesized means the NAS obtained the audio, not that the
browser played it. Test Voice is not tied to a chat, and restored messages
are not automatically spoken. Logs contain no audio, transcript, repeated
speech text, raw stderr, model paths or tokens; they are kept out of normal
chat history and model context. Deleting the conversation cascades to its
diagnostics.

The operator can select another explicit Vulkan device via
`MIKAN_OMNIVOICE_BACKEND=Vulkan1` in the existing relay user-service drop-in
(or `--omnivoice-backend Vulkan1`); default remains Vulkan0. Device numbering
must be confirmed on the actual hardware before changing it; it is a requested
backend ID, not a dynamically proven GPU model. This does not change Qwen's
device or start a resident TTS process.


0.9.120 candidate checks: 404 NAS tests, eight Python relay tests, TypeScript
and deployment build. Isolated 390px Chromium sent a completed real saved
fixture reply, started two simulated speech buffers, verified per-reply TTS
details (OmniVoice and Pocket fallback) and exported the matching two events.
The simulated relay validates diagnostic plumbing, not production GPU timing.

## Concurrent speech and inference (0.9.121 candidate)

Owner's live 0.9.120 export confirmed matching frontend/NAS commit 96615d0.
Qwen (Thinking Off) 743 output tokens at 146.12 t/s, 6.88s end-to-end; speech
began after reply persistence (first request +804ms). OmniVoice Vulkan0,
24 steps, 37/37 successful with no fallback, 206.33s audio / 94.87s synthesis
(total RTF 0.460). Short chunks approached RTF 1; longer chunks 0.27–0.35.
The isolated overlapping Qwen/OmniVoice benchmark was ~104 t/s. This is a
useful hardware baseline, not a measurement of the new concurrent browser path.

Voice output → Start speaking while writing is now enabled by default when
automatic voice is enabled (device-local opt-out). It consumes only explicit
server-authorized, guarded Radiance prose snapshots in Thinking Off. It can
start TTS and playback before Qwen finishes, then synthesize one phrase ahead
without repeating the prefix of the accepted answer. It never feeds provider
reasoning fields, structured tool arguments or arbitrary raw deltas into
speech; legacy, other models, Thinking On, private search approval, and Brain
Lab remain final-only. Code/structural markup is buffered. A tool transition
or changed preview discards its queued audio immediately, drains at most one
in-flight synthesis on the single-flight relay, and speaks the saved answer
instead. A provisional phrase that already played cannot be recalled.
Mute, stop, cancel, hide, lock and new turns invalidate the session.

The server reserves the final assistant ID without inserting a draft transcript;
early synthesis events are held in a bounded in-memory map and linked on
successful save (or retained stopped reply). Failed unsaved attempts are
discarded. The export marks requests started before persistence with
`duringGeneration: true`; dynamic chunk counts may be null rather than guessed.
Metrics describe synthesis attempts, not guaranteed playback, and can include
a retracted preview. No audio, preview prose or tool payload is stored there.
The existing 0.9.120 relay, engine settings, reference, and GPU selection
require no upgrade or change.

Checks: 408 NAS tests, eight Python relay tests, TypeScript/NAS build, 390px
Chromium mock-provider/relay fixture verified actual WebAudio start before the
provider completed, no repeated final phrase, linked diagnostics, tool
retraction and no page errors. Actual 24-step simultaneous Qwen throughput
and audio continuity on Mikan OS still require a live owner test. Compare
the same long prompt with the device-local progressive option off/on; later
repeat against the second Vulkan GPU if installed.


### Live 0.9.121 acceptance (owner export, December 31)
Matching 0.9.121 NAS build 820acd8; Thinking Off, 1127 output tokens at
110.91 t/s, 13.678s end-to-end, first visible text 3.284s. First synthesis
started 3.403s after send and audio returned at 5.249s, 8.429s before the
reply was saved; four of 22 synthesis requests started during generation.
All 22 succeeded using OmniVoice Vulkan0 at 24 steps: 285.68s audio /
85.561s synthesis (RTF 0.2995). Owner confirmed more responsive playback.
This compares different prompts to the preceding baseline and measures audio
availability, not actual sound onset. A second GPU is optional; preserve
current Radiance headroom.

## Named voice presets (0.9.122 candidate)

Control Center → Voice output → Voice reference. The first upgraded relay
automatically preserves the current active recording and exact transcript as
the named Mikan preset, including an existing custom reference. Pick a new
WAV and enter its words, name it, and choose Save as preset; this saves and
activates it in one transaction. The current voice can also be saved under a
new name without uploading anything. Select any stored voice and Activate
preset to switch its recording and transcript together. Play saved reference
and Test voice remain available. Save transcript / Save & activate voice
without a name only edits the working reference; named snapshots stay intact.
Engine, synthesis steps, backend and per-device playback preferences are
independent and unchanged during preset switches. Up to 20 unique names,
64 characters each. Remove an inactive preset only after explicit confirmation.

The private PC relay stores metadata atomically in the existing
managed-references/active.json (legacy state migrated on startup); matching
WAVs are retained while any preset or active reference uses the file. IDs are
server-generated, paths never exposed, and failed synth tests keep the prior
voice, engine and library. The original operator recording is never deleted.
Before updating, preserve a private backup of the original reference plus
managed-references directory; do not use an older relay to edit references
after saving presets, because it does not understand retained recordings.
Update both Beholder and the existing Mikan OS relay script; keep the original
WAV, service unit, credentials, engine settings and installed models unchanged.
Older relays show the upgrade hint and retain existing reference controls.
No reference content enters Git or chat history.

Candidate verification: 409 NAS tests, 12 Python relay tests, TypeScript and
NAS deployment build passed. Mobile-sized Chromium (390px) against actual NAS
and actual authenticated Python relay with synthetic WAVs and stub engines
verified automatic Mikan migration, upload + named save, switch to original,
exact transcript and unchanged 24 steps, reference Web Audio playback, refresh,
and switch back; no page errors. Regression tests cover legacy custom migration,
failed activation rollback, shared-file retention, stale/invalid requests and
inactive preset deletion. Real owner voice switching still pending update.
