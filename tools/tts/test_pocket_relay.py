import base64
import io
import http.client
import json
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import wave
from pocket_relay import Relay, VoiceReference, VoiceError, validate_wave

def sample(value=0):
    out=io.BytesIO()
    with wave.open(out,"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(8000)
        w.writeframes(bytes([value,0])*24000)
    return out.getvalue()

class Process:
    def __init__(self): self.dead=False
    def poll(self): return 0 if self.dead else None
    def terminate(self): self.dead=True
    def wait(self,timeout=None): return 0

class ReferenceTests(unittest.TestCase):
    def setUp(self):
        self.temp=TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.original=self.root/"mikan-reference.wav"
        self.original.write_bytes(sample())
        self.original.with_suffix(".txt").write_text("Original transcript.")
        self.original.with_name("mikan-reference-name.txt").write_text("original.wav")
        self.processes=[]
        self.fail=False
        def launch(binary,path,port,**kwargs):
            assert path.is_file()
            p=Process();self.processes.append(p);return p
        def render(port,text,**kwargs):
            if self.fail: raise VoiceError(502,"fixture failure")
            return sample()
        self.voice=VoiceReference(self.original,Path("fixture"),8766,launch=launch,render=render)
        self.voice.start()
    def tearDown(self):
        self.voice.close()
        self.temp.cleanup()
    def payload(self,**kw):
        return {"action":"save","confirm":True,"expectedRevision":self.voice.metadata()["revision"],"transcript":"New words",**kw}
    def replacement(self):
        return self.payload(filename="new.wav",audioBase64=base64.b64encode(sample(5)).decode())
    def test_original_metadata_and_transcript_only_persist(self):
        self.assertEqual(self.voice.metadata()["filename"],"original.wav")
        self.assertEqual(self.voice.metadata()["transcript"],"Original transcript.")
        self.voice.replace(self.payload())
        self.assertEqual(len(self.processes),1)
        resumed=VoiceReference(self.original,Path("fixture"),8766)
        self.assertEqual(resumed.metadata()["transcript"],"New words")
        self.assertEqual(resumed.path(),self.original)
    def test_candidate_failure_keeps_previous(self):
        self.fail=True
        with self.assertRaises(VoiceError): self.voice.replace(self.replacement())
        self.assertFalse(self.processes[0].dead)
        self.assertTrue(self.processes[1].dead)
        self.assertEqual(self.voice.path(),self.original)
        self.assertFalse(self.voice.state_path.exists())
        self.assertEqual(list(self.voice.directory.iterdir()),[])
    def test_activation_and_restore(self):
        original=self.original.read_bytes()
        meta=self.voice.replace(self.replacement())
        replacement=self.voice.path()
        self.assertEqual(meta["filename"],"new.wav")
        self.assertFalse(meta["original"])
        self.assertTrue(self.processes[0].dead)
        self.assertEqual(replacement.read_bytes(),sample(5))
        self.assertEqual(self.original.read_bytes(),original)
        resumed=VoiceReference(self.original,Path("fixture"),8766)
        self.assertEqual(resumed.path(),replacement)
        self.voice.replace({"action":"restore","expectedRevision":meta["revision"],"confirm":True})
        self.assertEqual(self.voice.path(),self.original)
        self.assertFalse(replacement.exists())
        self.assertEqual(self.voice.metadata()["transcript"],"Original transcript.")
    def test_stale_and_invalid_wav(self):
        with self.assertRaises(VoiceError): self.voice.replace(self.payload(expectedRevision="stale"))
        with self.assertRaises(VoiceError): self.voice.replace(self.payload(filename="../secret.wav",audioBase64="AAAA"))
        with self.assertRaises(VoiceError): self.voice.replace(self.payload(filename="invalid.wav",audioBase64="AAAA"))
        with self.assertRaises(VoiceError): validate_wave(b"garbage")
        self.assertEqual(len(self.processes),1)
    def test_http_reference_requires_relay_token(self):
        server=ThreadingHTTPServer(("127.0.0.1",0),Relay)
        server.token="a"*48
        server.voice=self.voice
        server.speech_lock=threading.Lock()
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        conn=http.client.HTTPConnection("127.0.0.1",server.server_port,timeout=5)
        headers={"Authorization":"Bearer "+server.token,"Content-Type":"application/json"}
        try:
            conn.request("GET","/reference")
            res=conn.getresponse();self.assertEqual(res.status,401);res.read()
            conn.request("GET","/reference/audio",headers=headers)
            res=conn.getresponse();self.assertEqual(res.status,200);self.assertEqual(res.read(),self.original.read_bytes())
            conn.request("POST","/reference",json.dumps(self.payload()),headers)
            res=conn.getresponse();self.assertEqual(res.status,200);self.assertEqual(json.loads(res.read())["transcript"],"New words")
        finally:
            conn.close();server.shutdown();server.server_close();thread.join()
    def test_original_not_deleted_when_replaced_twice(self):
        self.voice.replace(self.replacement())
        first=self.voice.path()
        self.voice.replace(self.replacement())
        self.assertFalse(first.exists())
        self.assertTrue(self.original.exists())

if __name__ == "__main__":
    unittest.main()
