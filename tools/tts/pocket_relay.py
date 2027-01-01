#!/usr/bin/env python3
"""Private authenticated PC relay for the owner's locally cloned Pocket voice.

Pocket's general-purpose HTTP API stays on loopback. The relay accepts only
bounded text, never voice paths, URLs, voice uploads, or arbitrary requests.
"""
import argparse
import hmac
import http.client
import ipaddress
import json
import os
from pathlib import Path
import stat
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlencode

MAX_BYTES = 2 * 1024 * 1024
MAX_TEXT = 420

class Relay(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Do not log private utterances or secrets.
    def setup(self):
        super().setup()
        self.connection.settimeout(50)
    def reply(self, status, data, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)
    def error(self, status, message):
        self.reply(status, json.dumps({"error": message}).encode())
    def do_POST(self):
        if not hmac.compare_digest(self.headers.get("Authorization", "").encode(), ("Bearer "+self.server.token).encode()):
            return self.error(401, "Authorization required")
        if self.path != "/speak":
            return self.error(404, "Not found")
        if self.headers.get("Transfer-Encoding"):
            return self.error(400, "Unsupported transfer encoding")
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 3000:
                raise ValueError()
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict) or set(body) != {"text"} or not isinstance(body["text"], str) or not 0 < len(body["text"].strip()) <= MAX_TEXT:
                raise ValueError()
        except (ValueError, TypeError, OSError):
            return self.error(400, "Invalid text request")
        if not self.server.speech_lock.acquire(blocking=False):
            return self.error(409, "Voice busy")
        conn = None
        try:
            conn = http.client.HTTPConnection("127.0.0.1", self.server.pocket_port, timeout=40)
            conn.request("POST", "/tts", urlencode({"text": body["text"]}), {"Content-Type": "application/x-www-form-urlencoded"})
            res = conn.getresponse()
            if res.status != 200 or not res.getheader("Content-Type", "").lower().startswith("audio/"):
                return self.error(502, "Local Pocket TTS unavailable")
            wav = res.read(MAX_BYTES+1)
            if len(wav)>MAX_BYTES or not wav.startswith(b"RIFF") or wav[8:12] != b"WAVE":
                return self.error(502, "Invalid local voice audio")
            self.reply(200, wav, "audio/wav")
        except (OSError, http.client.HTTPException):
            try:
                self.error(502, "Local voice interrupted")
            except OSError:
                pass
        finally:
            if conn:
                conn.close()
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
    ip=ipaddress.IPv4Address(args.bind)
    if ip not in ipaddress.IPv4Network("100.64.0.0/10") and not ip.is_loopback:
        p.error("Bind only to a Tailscale IPv4 or local loopback address")
    if not 1024<=args.port<=65535 or not 1024<=args.pocket_port<=65535 or args.port==args.pocket_port:
        p.error("Invalid local ports")
    if args.token_file.stat().st_mode & (stat.S_IRWXG|stat.S_IRWXO):
        p.error("Token file must be private (chmod 600)")
    token=args.token_file.read_text().strip()
    if not 32<=len(token)<=256 or not token.isascii() or not all(33<=ord(c)<=126 for c in token):
        p.error("Invalid relay token")
    reference=args.reference.expanduser().resolve(strict=True)
    binary=args.pocket_bin.expanduser().resolve(strict=True)
    if not reference.is_file() or reference.suffix.lower()!=".wav" or not 44<reference.stat().st_size<=6*1024*1024:
        p.error("Select your own Mikan voice reference WAV, <=6 MiB")
    if not binary.is_file() or not os.access(binary,os.X_OK):
        p.error("Select the installed Pocket TTS executable")
    # Refuse to unknowingly attach to a pre-existing instance with a different voice.
    probe=http.client.HTTPConnection("127.0.0.1",args.pocket_port,timeout=1)
    try:
        probe.connect()
    except OSError:
        pass
    else:
        p.error("Pocket port already in use. Stop the previous instance or choose a separate port.")
    finally:
        probe.close()
    with ThreadingHTTPServer((args.bind,args.port),Relay) as server:
        server.token=token; server.pocket_port=args.pocket_port; server.speech_lock=threading.Lock()
        env={**os.environ,"OMP_NUM_THREADS":"2","RAYON_NUM_THREADS":"2","OPENBLAS_NUM_THREADS":"2"}
        proc=subprocess.Popen([str(binary),"serve","--host","127.0.0.1","--port",str(args.pocket_port),"--language","english","--default-voice",str(reference)],env=env)
        try:
            for _ in range(120):
                if proc.poll() is not None:
                    raise RuntimeError("Pocket TTS quit during startup; check model access and voice reference")
                conn=http.client.HTTPConnection("127.0.0.1",args.pocket_port,timeout=1)
                try:
                    conn.connect()
                    break
                except OSError:
                    time.sleep(1)
                finally:
                    conn.close()
            else:
                raise RuntimeError("Pocket TTS did not start in time")
            if proc.poll() is not None:
                raise RuntimeError("Pocket TTS failed")
            print(f"Private Mikan voice relay ready at http://{args.bind}:{args.port}; Pocket on loopback.",flush=True)
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            if proc.poll() is None:
                proc.terminate()
                try: proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill();proc.wait()

if __name__=="__main__":
    main()
