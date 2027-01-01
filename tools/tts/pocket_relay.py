#!/usr/bin/env python3
"""Private authenticated PC relay for the owner's locally cloned Pocket voice.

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
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status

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

class VoiceReference:
    """Only server-generated filenames under the local reference directory."""
    def __init__(self, reference, binary, port, *, launch=start_pocket, render=synthesize):
        self.original = reference
        self.binary = binary
        self.port = port
        self.launch = launch
        self.render = render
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
            self.state = saved
        if not self.path().is_file():
            raise RuntimeError("Active voice reference is missing")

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
        return {"revision":self.state["revision"], "filename":self.state["filename"], "transcript":self.state["transcript"], "sizeBytes":self.path().stat().st_size, "original":self.state["file"] is None}

    def start(self):
        self.proc = self.launch(self.binary, self.path(), self.port)

    def close(self):
        terminate(self.proc)

    def replace(self, body):
        if not isinstance(body, dict) or body.get("confirm") is not True or body.get("action") not in ("save", "restore") or not isinstance(body.get("expectedRevision"), str):
            raise VoiceError(400, "Invalid reference request")
        if body["expectedRevision"] != self.state["revision"]:
            raise VoiceError(409, "Reference changed. Refresh Voice settings before saving")
        if body["action"] == "restore":
            if set(body) != {"action", "expectedRevision", "confirm"}:
                raise VoiceError(400, "Invalid restore request")
            candidate = self.original_state()
        else:
            if not set(body) <= {"action", "expectedRevision", "confirm", "transcript", "filename", "audioBase64"} or not isinstance(body.get("transcript"), str) or len(body["transcript"]) > MAX_TRANSCRIPT:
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

        proc = None
        switched = candidate["file"] != self.state["file"]
        old_path = self.path()
        try:
            if switched:
                # Keep the current engine running until the candidate succeeds.
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", 0))
                    port = sock.getsockname()[1]
                path = staged if staged else self.original
                proc = self.launch(self.binary, path, port, wait_seconds=45)
                self.render(port, "Hello. This is a voice test.", timeout=20)
            private_write(self.state_path, json.dumps(candidate, ensure_ascii=False).encode())
            self.state = candidate
            if switched:
                old = self.proc
                self.proc = proc
                self.port = port
                proc = None
                # Activation is already committed. Cleanup cannot turn a
                # successful activation into a false rollback claim.
                try: terminate(old)
                except OSError: pass
                if old_path != self.original:
                    try: old_path.unlink(missing_ok=True)
                    except OSError: pass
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
    def reply(self, status, data, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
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
                return self.reply(200, self.server.voice.path().read_bytes(), "audio/wav")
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
            port = self.server.voice.port if hasattr(self.server, "voice") else self.server.pocket_port
            return self.reply(200, synthesize(port, body["text"]), "audio/wav")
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
    voice = VoiceReference(reference, binary, args.pocket_port)
    with ThreadingHTTPServer((args.bind,args.port),Relay) as server:
        server.token = token
        server.voice = voice
        server.speech_lock = threading.Lock()
        try:
            voice.start()
            print(f"Private Mikan voice relay ready at http://{args.bind}:{args.port}; Pocket on loopback.",flush=True)
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            voice.close()

if __name__ == "__main__":
    main()
