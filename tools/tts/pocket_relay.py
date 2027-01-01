#!/usr/bin/env python3
"""Private authenticated PC relay for local Pocket and OmniVoice speech.

Pocket's general-purpose HTTP API stays on loopback. The relay accepts bounded
speech and owner-approved reference WAV/transcript updates, never arbitrary paths
or URLs. A candidate must start and synthesize before the active voice changes.
"""
import argparse
import base64
import binascii
import hmac
import http.client
import io
import ipaddress
import json
import os
from pathlib import Path
import socket
import stat
import subprocess
import tempfile
import threading
import time
import uuid
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode

MAX_BYTES = 2 * 1024 * 1024
MAX_TEXT = 420
MAX_REFERENCE = 6 * 1024 * 1024
MAX_REFERENCE_BODY = 8 * 1024 * 1024 + 32768
MAX_TRANSCRIPT = 4000

class VoiceError(Exception):
    def __init__(self, status, message, reason=None):
        super().__init__(message)
        self.status = status
        self.reason = reason

def validate_wave(data):
    if len(data) > MAX_REFERENCE or len(data) < 44:
        raise VoiceError(400, "Reference WAV must be 3–30 seconds and at most 6 MiB")
    try:
        with wave.open(io.BytesIO(data), "rb") as f:
            duration = f.getnframes() / f.getframerate()
            if f.getnchannels() not in (1, 2) or f.getsampwidth() != 2 or not 8000 <= f.getframerate() <= 48000 or not 3 <= duration <= 30:
                raise ValueError()
            if len(f.readframes(f.getnframes())) != f.getnframes() * f.getnchannels() * 2:
                raise ValueError()
    except (wave.Error, EOFError, ValueError, ZeroDivisionError):
        raise VoiceError(400, "Use a complete 16-bit PCM WAV, mono or stereo, 8–48 kHz, 3–30 seconds") from None

def private_write(path, data):
    fd, temp = tempfile.mkstemp(dir=path.parent, prefix=".voice-", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)

def terminate(proc):
    if proc is not None and proc.poll() is None:
        proc.terminate()
        try: proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()

def port_open(port):
    with socket.socket() as sock:
        sock.settimeout(0.5)
        return sock.connect_ex(("127.0.0.1", port)) == 0

def start_pocket(binary, reference, port, wait_seconds=120):
    if port_open(port):
        raise RuntimeError("Pocket port already in use")
    env = {**os.environ, "OMP_NUM_THREADS":"2", "RAYON_NUM_THREADS":"2", "OPENBLAS_NUM_THREADS":"2"}
    proc = subprocess.Popen([str(binary), "serve", "--host", "127.0.0.1", "--port", str(port), "--language", "english", "--default-voice", str(reference)], env=env)
    try:
        deadline = time.monotonic() + wait_seconds
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                raise RuntimeError("Pocket TTS quit during startup")
            if port_open(port):
                return proc
            time.sleep(0.25)
        raise RuntimeError("Pocket TTS did not start in time")
    except BaseException:
        terminate(proc)
        raise

def synthesize(port, text, timeout=40):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        conn.request("POST", "/tts", urlencode({"text":text}), {"Content-Type":"application/x-www-form-urlencoded"})
        res = conn.getresponse()
        if res.status != 200 or not res.getheader("Content-Type", "").lower().startswith("audio/"):
            raise VoiceError(502, "Local Pocket TTS unavailable")
        wav = res.read(MAX_BYTES+1)
        if len(wav)>MAX_BYTES or len(wav)<46 or not wav.startswith(b"RIFF") or wav[8:12] != b"WAVE":
            raise VoiceError(502, "Invalid local voice audio")
        return wav
    finally:
        conn.close()

class OmniVoice:
    """One-shot Vulkan synthesis. No persistent GPU allocations or remote inputs."""
    def __init__(self, directory, backend="Vulkan0"):
        if backend not in tuple(f"Vulkan{i}" for i in range(16)): raise ValueError("Select an explicit Vulkan device")
        self.backend = backend
        self.directory = Path(directory).expanduser().resolve()
        self.binary = self.directory / "build/omnivoice-tts"
        self.model = self.directory / "models/omnivoice-base-Q8_0.gguf"
        self.codec = self.directory / "models/omnivoice-tokenizer-F32.gguf"

    def available(self):
        return self.binary.is_file() and os.access(self.binary, os.X_OK) and self.model.is_file() and self.codec.is_file()

    def render(self, reference, transcript, text, steps=16):
        if not self.available():
            raise VoiceError(502, "OmniVoice runtime unavailable", "runtime-unavailable")
        if not transcript.strip():
            raise VoiceError(502, "OmniVoice requires a reference transcript", "missing-transcript")
        try:
            with tempfile.TemporaryDirectory(prefix="mikan-omni-") as work:
                work = Path(work)
                transcript_path = work / "reference.txt"
                private_write(transcript_path, transcript.encode("utf-8"))
                output = work / "speech.wav"
                subprocess.run([str(self.binary), "--model", str(self.model),
                    "--codec", str(self.codec), "--ref-wav", str(reference),
                    "--ref-text", str(transcript_path), "--lang", "English",
                    "--steps", str(steps), "-o", str(output)], cwd=self.directory,
                    input=text.encode("utf-8"), stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL, check=True, timeout=18,
                    env={**os.environ,"GGML_BACKEND":self.backend})
                if not 44 < output.stat().st_size <= MAX_BYTES:
                    raise ValueError()
                with wave.open(str(output), "rb") as audio:
                    if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1,2,24000):
                        raise ValueError()
                    frames = audio.readframes(audio.getnframes())
                    if not frames or len(frames) != audio.getnframes()*2:
                        raise ValueError()
                # Match Pocket's canonical mono 24 kHz PCM envelope.
                result = io.BytesIO()
                with wave.open(result, "wb") as wav:
                    wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(24000)
                    wav.writeframes(frames)
                return result.getvalue()
        except subprocess.TimeoutExpired:
            raise VoiceError(502, "OmniVoice synthesis timed out", "timeout") from None
        except (OSError, subprocess.SubprocessError):
            raise VoiceError(502, "OmniVoice synthesis unavailable", "process-failed") from None
        except (ValueError, wave.Error, EOFError):
            raise VoiceError(502, "OmniVoice audio invalid", "invalid-audio") from None

class VoiceReference:
    """Only server-generated filenames under the local reference directory."""
    def __init__(self, reference, binary, port, *, launch=start_pocket, render=synthesize, omni=None):
        self.original = reference
        self.binary = binary
        self.port = port
        self.launch = launch
        self.render = render
        self.omni = omni
        self.last_engine = None
        self.last_metrics = None
        self.proc = None
        self.directory = reference.parent / "managed-references"
        self.directory.mkdir(mode=0o700, exist_ok=True)
        self.directory.chmod(0o700)
        self.state_path = self.directory / "active.json"
        self.state = self.original_state()
        if self.state_path.exists():
            saved = json.loads(self.state_path.read_text())
            # Never accept user paths, even if the metadata file is malformed.
            file = saved.get("file")
            if file is not None and (not isinstance(file, str) or len(file) != 36 or not file.endswith(".wav") or any(c not in "0123456789abcdef" for c in file[:-4])):
                raise RuntimeError("Invalid local voice reference state")
            if not isinstance(saved.get("revision"), str) or not isinstance(saved.get("filename"), str) or not isinstance(saved.get("transcript"), str):
                raise RuntimeError("Invalid local voice reference state")
            if saved.get("engine", "pocket") not in ("pocket", "omnivoice") or type(saved.get("steps",16)) is not int or not 8<=saved.get("steps",16)<=32:
                raise RuntimeError("Invalid local voice engine")
            self.state = saved
        if not self.path().is_file():
            raise RuntimeError("Active voice reference is missing")
        if "presets" not in self.state:
            # Preserve the exact existing active voice, even if it is a custom
            # recording or an edited transcript. Never require re-uploading it.
            self.state["presets"] = [{"id":"0"*32, "name":"Mikan", **self.snapshot(self.state)}]
            if self.state_path.exists():
                private_write(self.state_path, json.dumps(self.state, ensure_ascii=False).encode())
        presets = self.state["presets"]
        if not isinstance(presets, list) or len(presets)>20:
            raise RuntimeError("Invalid voice preset library")
        ids=set()
        for preset in presets:
            if (not isinstance(preset,dict) or not self.valid_id(preset.get("id")) or preset["id"] in ids
                or not self.valid_name(preset.get("name")) or not self.valid_reference(preset)):
                raise RuntimeError("Invalid voice preset library")
            ids.add(preset["id"])

    @staticmethod
    def valid_id(value):
        return isinstance(value,str) and len(value)==32 and all(c in "0123456789abcdef" for c in value)

    @staticmethod
    def valid_name(value):
        return isinstance(value,str) and 1<=len(value.strip())<=64 and all(ord(c)>=32 for c in value)

    @staticmethod
    def snapshot(state):
        return {key:state[key] for key in ("file","filename","transcript")}

    @classmethod
    def valid_reference(cls, state):
        file=state.get("file")
        return ("file" in state and (file is None or isinstance(file,str) and file.endswith(".wav") and cls.valid_id(file[:-4]))
                and isinstance(state.get("filename"),str) and len(state["filename"])<=128
                and isinstance(state.get("transcript"),str) and len(state["transcript"])<=MAX_TRANSCRIPT)

    def active_preset(self):
        matches=[p["id"] for p in self.state["presets"] if self.snapshot(p)==self.snapshot(self.state)]
        selected=self.state.get("selectedPresetId")
        return selected if selected in matches else (matches[0] if matches else None)

    def discard_unused(self, path):
        if path!=self.original and path.name!=self.state["file"] and not any(p["file"]==path.name for p in self.state["presets"]):
            try: path.unlink(missing_ok=True)
            except OSError: pass

    def original_state(self):
        def read_sidecar(path, fallback):
            try: return path.read_text(encoding="utf-8-sig").strip()
            except (OSError, UnicodeError): return fallback
        name = read_sidecar(self.original.with_name(self.original.stem+"-name.txt"), self.original.name)
        transcript = read_sidecar(self.original.with_suffix(".txt"), "")
        return {"file":None, "revision":"original", "filename":name[:128], "transcript":transcript[:MAX_TRANSCRIPT]}

    def path(self):
        return self.directory / self.state["file"] if self.state["file"] else self.original

    def metadata(self):
        return {"revision":self.state["revision"], "filename":self.state["filename"], "transcript":self.state["transcript"], "sizeBytes":self.path().stat().st_size, "original":self.state["file"] is None, "engine":self.state.get("engine","pocket"), "omniAvailable":bool(self.omni and self.omni.available()), "steps":self.state.get("steps",16), "lastEngine":self.last_engine, "presets":[{"id":p["id"],"name":p["name"],"filename":p["filename"]} for p in self.state["presets"]], "activePresetId":self.active_preset()}

    def start(self):
        self.proc = self.launch(self.binary, self.path(), self.port)

    def close(self):
        terminate(self.proc)

    def speak(self, text):
        started = time.monotonic()
        requested = self.state.get("engine", "pocket")
        steps = self.state.get("steps",16)
        self.last_metrics = None
        metrics = {"requestedEngine":requested, "selectedSteps":steps if requested=="omnivoice" else None,
                   "backend":getattr(self.omni,"backend",None) if requested=="omnivoice" else None}
        if requested == "omnivoice":
            try:
                if self.omni is None: raise VoiceError(502, "OmniVoice unavailable", "runtime-unavailable")
                audio = self.omni.render(self.path(), self.state["transcript"], text, steps)
                self.last_engine = "omnivoice"
                metrics.update(synthesisMs=round((time.monotonic()-started)*1000),actualSteps=steps)
            except VoiceError as error:
                fallback_started = time.monotonic()
                metrics.update(fallbackReason=error.reason or "synthesis-failed",
                               failedAttemptMs=round((fallback_started-started)*1000),actualSteps=None)
                # At most 18s for GPU attempt, leaving time for the CPU fallback.
                audio = self.render(self.port, text, timeout=24)
                self.last_engine = "pocket-fallback"
                metrics["synthesisMs"] = round((time.monotonic()-fallback_started)*1000)
        else:
            audio = self.render(self.port, text)
            self.last_engine = "pocket"
            metrics.update(synthesisMs=round((time.monotonic()-started)*1000),actualSteps=None)
        metrics.update(actualEngine=self.last_engine,relayElapsedMs=round((time.monotonic()-started)*1000))
        self.last_metrics = metrics
        return audio, self.last_engine

    def replace(self, body):
        if not isinstance(body, dict) or body.get("confirm") is not True or body.get("action") not in ("save", "restore", "engine", "preset-activate", "preset-delete") or not isinstance(body.get("expectedRevision"), str):
            raise VoiceError(400, "Invalid reference request")
        if body["expectedRevision"] != self.state["revision"]:
            raise VoiceError(409, "Reference changed. Refresh Voice settings before saving")
        if body["action"] == "engine":
            if set(body) != {"action","expectedRevision","confirm","engine","steps"} or body["engine"] not in ("pocket","omnivoice") or type(body["steps"]) is not int or not 8<=body["steps"]<=32:
                raise VoiceError(400, "Invalid voice engine")
            if body["engine"] == "omnivoice":
                if not self.omni or not self.omni.available() or not self.state["transcript"].strip():
                    raise VoiceError(400, "Install OmniVoice and save the exact reference transcript first")
                try: self.omni.render(self.path(), self.state["transcript"], "Hello. This is a voice test.", body["steps"])
                except VoiceError: raise VoiceError(502, "OmniVoice test failed. Previous engine kept") from None
            candidate = {**self.state, "engine":body["engine"], "steps":body["steps"], "revision":uuid.uuid4().hex}
            private_write(self.state_path, json.dumps(candidate, ensure_ascii=False).encode())
            self.state = candidate
            self.last_engine = None
            return self.metadata()
        preset = None
        if body["action"] in ("preset-activate","preset-delete"):
            if set(body)!={"action","expectedRevision","confirm","presetId"} or not self.valid_id(body["presetId"]):
                raise VoiceError(400,"Invalid voice preset request")
            preset=next((p for p in self.state["presets"] if p["id"]==body["presetId"]),None)
            if preset is None:
                raise VoiceError(400,"Voice preset not found")
            if body["action"]=="preset-delete":
                if preset["id"]==self.active_preset():
                    raise VoiceError(400,"Switch voices before deleting the active preset")
                candidate={**self.state,"revision":uuid.uuid4().hex,"presets":[p for p in self.state["presets"] if p["id"]!=preset["id"]]}
                private_write(self.state_path,json.dumps(candidate,ensure_ascii=False).encode())
                self.state=candidate
                if preset["file"]: self.discard_unused(self.directory/preset["file"])
                return self.metadata()
        preset_name=body.get("presetName")
        if "presetName" in body:
            if body["action"]!="save" or not self.valid_name(preset_name):
                raise VoiceError(400,"Enter a voice preset name (1–64 characters)")
            preset_name=preset_name.strip()
            if len(self.state["presets"])>=20 or any(p["name"].casefold()==preset_name.casefold() for p in self.state["presets"]):
                raise VoiceError(400,"Use a unique preset name; up to 20 presets")
        if preset is not None:
            candidate={**self.state,**self.snapshot(preset),"selectedPresetId":preset["id"]}
        elif body["action"] == "restore":
            if set(body) != {"action", "expectedRevision", "confirm"}:
                raise VoiceError(400, "Invalid restore request")
            candidate = {**self.original_state(),"engine":self.state.get("engine","pocket"),"steps":self.state.get("steps",16),"presets":self.state["presets"]}
        else:
            if not set(body) <= {"action", "expectedRevision", "confirm", "transcript", "filename", "audioBase64", "presetName"} or not isinstance(body.get("transcript"), str) or len(body["transcript"]) > MAX_TRANSCRIPT:
                raise VoiceError(400, "Reference transcript must be at most 4000 characters")
            candidate = {**self.state, "transcript":body["transcript"]}
        candidate["revision"] = uuid.uuid4().hex
        staged = None
        if "audioBase64" in body:
            name = body.get("filename")
            encoded = body["audioBase64"]
            if not isinstance(name, str) or not 1 <= len(name) <= 128 or not name.lower().endswith(".wav") or any(c in name for c in "/\\") or any(ord(c)<32 for c in name) or not isinstance(encoded, str) or len(encoded) > MAX_REFERENCE_BODY:
                raise VoiceError(400, "Select a WAV file with a valid filename")
            try: data = base64.b64decode(encoded, validate=True)
            except (ValueError, binascii.Error): raise VoiceError(400, "Invalid WAV encoding") from None
            validate_wave(data)
            candidate["file"] = uuid.uuid4().hex + ".wav"
            candidate["filename"] = name
            staged = self.directory / candidate["file"]
            private_write(staged, data)
        elif "filename" in body:
            raise VoiceError(400, "A filename requires a WAV upload")

        if preset_name:
            candidate["selectedPresetId"]=uuid.uuid4().hex
            candidate["presets"]=[*self.state["presets"],{"id":candidate["selectedPresetId"],"name":preset_name,**self.snapshot(candidate)}]
        proc = None
        switched = candidate["file"] != self.state["file"]
        old_path = self.path()
        path = self.directory / candidate["file"] if candidate["file"] else self.original
        try:
            if switched:
                # Keep the current engine running until the candidate succeeds.
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", 0))
                    port = sock.getsockname()[1]
                proc = self.launch(self.binary, path, port, wait_seconds=45)
                self.render(port, "Hello. This is a voice test.", timeout=20)
            if candidate.get("engine") == "omnivoice":
                if not self.omni or not candidate["transcript"].strip():
                    raise VoiceError(502, "OmniVoice reference test unavailable")
                self.omni.render(path,
                                 candidate["transcript"], "Hello. This is a voice test.",candidate.get("steps",16))
            private_write(self.state_path, json.dumps(candidate, ensure_ascii=False).encode())
            self.state = candidate
            self.last_engine = None
            if switched:
                old = self.proc
                self.proc = proc
                self.port = port
                proc = None
                # Activation is already committed. Cleanup cannot turn a
                # successful activation into a false rollback claim.
                try: terminate(old)
                except OSError: pass
                self.discard_unused(old_path)
            return self.metadata()
        except (OSError, RuntimeError, http.client.HTTPException, VoiceError):
            if proc is not None: terminate(proc)
            if staged is not None and self.state["file"] != staged.name: staged.unlink(missing_ok=True)
            raise VoiceError(502, "Could not activate the reference. The previous voice was kept") from None

class Relay(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def setup(self):
        super().setup()
        self.connection.settimeout(90)
    def reply(self, status, data, content_type="application/json", engine=None, metrics=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if engine: self.send_header("X-Mikan-Voice-Engine", engine)
        if metrics: self.send_header("X-Mikan-Voice-Metrics", json.dumps(metrics, separators=(",",":")))
        self.end_headers()
        self.wfile.write(data)
    def error(self, status, message):
        self.reply(status, json.dumps({"error":message}).encode())
    def authorized(self):
        return hmac.compare_digest(self.headers.get("Authorization", "").encode(), ("Bearer "+self.server.token).encode())
    def do_GET(self):
        if not self.authorized(): return self.error(401, "Authorization required")
        if self.path not in ("/reference", "/reference/audio"): return self.error(404, "Not found")
        with self.server.speech_lock:
            try:
                if self.path == "/reference":
                    return self.reply(200, json.dumps(self.server.voice.metadata()).encode())
                with self.server.voice.path().open("rb") as f: data = f.read(MAX_REFERENCE+1)
                if len(data)>MAX_REFERENCE: return self.error(502, "Local voice reference exceeds limit")
                return self.reply(200, data, "audio/wav")
            except OSError: return self.error(502, "Local voice reference unavailable")
    def do_POST(self):
        if not self.authorized(): return self.error(401, "Authorization required")
        if self.path not in ("/speak", "/reference"): return self.error(404, "Not found")
        if self.headers.get("Transfer-Encoding"): return self.error(400, "Unsupported transfer encoding")
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= (MAX_REFERENCE_BODY if self.path == "/reference" else 3000): raise ValueError()
            body = json.loads(self.rfile.read(size))
            if self.path == "/speak" and (not isinstance(body, dict) or set(body) != {"text"} or not isinstance(body["text"], str) or not 0 < len(body["text"].strip()) <= MAX_TEXT): raise ValueError()
        except (ValueError, TypeError, OSError): return self.error(400, "Invalid voice request")
        if not self.server.speech_lock.acquire(blocking=False): return self.error(409, "Voice busy")
        try:
            if self.path == "/reference":
                return self.reply(200, json.dumps(self.server.voice.replace(body)).encode())
            # Compatibility with isolated existing relay fixtures.
            if hasattr(self.server, "voice"):
                audio, engine = self.server.voice.speak(body["text"])
                return self.reply(200, audio, "audio/wav", engine, self.server.voice.last_metrics)
            return self.reply(200, synthesize(self.server.pocket_port, body["text"]), "audio/wav")
        except VoiceError as e:
            try: self.error(e.status, str(e))
            except OSError: pass
        except (OSError, http.client.HTTPException):
            try: self.error(502, "Local voice interrupted")
            except OSError: pass
        finally:
            self.server.speech_lock.release()

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--bind", required=True, help="Mikan OS Tailscale IPv4 address")
    p.add_argument("--port", type=int, default=8767)
    p.add_argument("--pocket-port", type=int, default=8766)
    p.add_argument("--token-file", type=Path, required=True)
    p.add_argument("--pocket-bin", type=Path, required=True)
    p.add_argument("--reference", type=Path, required=True, help="Owner's existing authorized voice WAV")
    p.add_argument("--omnivoice-dir", default=os.environ.get("MIKAN_OMNIVOICE_DIR"), help="Optional local OmniVoice runtime folder")
    p.add_argument("--omnivoice-backend",default=os.environ.get("MIKAN_OMNIVOICE_BACKEND","Vulkan0"),choices=tuple(f"Vulkan{i}" for i in range(16)))
    args = p.parse_args()
    ip = ipaddress.IPv4Address(args.bind)
    if ip not in ipaddress.IPv4Network("100.64.0.0/10") and not ip.is_loopback: p.error("Bind only to a Tailscale IPv4 or local loopback address")
    if not 1024<=args.port<=65535 or not 1024<=args.pocket_port<=65535 or args.port==args.pocket_port: p.error("Invalid local ports")
    if args.token_file.stat().st_mode & (stat.S_IRWXG|stat.S_IRWXO): p.error("Token file must be private (chmod 600)")
    token = args.token_file.read_text().strip()
    if not 32<=len(token)<=256 or not token.isascii() or not all(33<=ord(c)<=126 for c in token): p.error("Invalid relay token")
    reference = args.reference.expanduser().resolve(strict=True)
    binary = args.pocket_bin.expanduser().resolve(strict=True)
    if not reference.is_file() or reference.suffix.lower() != ".wav" or not 44 < reference.stat().st_size <= MAX_REFERENCE: p.error("Select your own Mikan voice reference WAV, <=6 MiB")
    if not binary.is_file() or not os.access(binary, os.X_OK): p.error("Select the installed Pocket TTS executable")
    voice = VoiceReference(reference, binary, args.pocket_port, omni=OmniVoice(args.omnivoice_dir,args.omnivoice_backend) if args.omnivoice_dir else None)
    with ThreadingHTTPServer((args.bind,args.port),Relay) as server:
        server.token = token
        server.voice = voice
        server.speech_lock = threading.Lock()
        try:
            voice.start()
            print(f"Private Mikan voice relay ready at http://{args.bind}:{args.port}; Pocket on loopback; optional OmniVoice runs on demand.",flush=True)
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            voice.close()

if __name__ == "__main__":
    main()
