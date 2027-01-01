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
from pocket_relay import Relay, VoiceReference, VoiceError, validate_wave, OmniVoice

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
    def preset_action(self, action, preset_id):
        return self.voice.replace({"action":action,"confirm":True,"expectedRevision":self.voice.metadata()["revision"],"presetId":preset_id})

    def test_named_presets_keep_exact_recording_and_transcript(self):
        initial=self.voice.metadata()["activePresetId"]
        meta=self.voice.replace({**self.replacement(),"presetName":"Soft Mikan"})
        custom_id=meta["activePresetId"]
        custom_path=self.voice.path()
        self.assertNotEqual(initial,custom_id)
        self.assertEqual([p["name"] for p in meta["presets"]],["Mikan","Soft Mikan"])
        self.preset_action("preset-activate",initial)
        self.assertEqual(self.voice.metadata()["transcript"],"Original transcript.")
        self.assertTrue(custom_path.is_file())
        self.voice.close()
        self.voice=VoiceReference(self.original,Path("fixture"),8766,launch=self.voice.launch,render=self.voice.render)
        self.voice.start()
        self.preset_action("preset-activate",custom_id)
        self.assertEqual(self.voice.metadata()["transcript"],"New words")
        self.assertEqual(self.voice.path().read_bytes(),sample(5))
        self.assertEqual(self.voice.metadata()["activePresetId"],custom_id)
        # Ordinary edits cannot overwrite a named snapshot.
        self.voice.replace(self.payload(transcript="Edited"))
        self.assertIsNone(self.voice.metadata()["activePresetId"])
        self.preset_action("preset-activate",custom_id)
        self.assertEqual(self.voice.metadata()["transcript"],"New words")
        with self.assertRaises(VoiceError): self.preset_action("preset-delete",custom_id)
        self.preset_action("preset-activate",initial)
        self.preset_action("preset-delete",custom_id)
        self.assertFalse(custom_path.exists())

    def test_legacy_custom_voice_migration_and_failed_preset_switch(self):
        self.voice.replace(self.replacement())
        old_path=self.voice.path()
        legacy={k:v for k,v in self.voice.state.items() if k not in ("presets","selectedPresetId")}
        self.voice.state_path.write_text(json.dumps(legacy))
        self.voice.close()
        self.voice=VoiceReference(self.original,Path("fixture"),8766,launch=self.voice.launch,render=self.voice.render)
        self.voice.start()
        initial=self.voice.metadata()["activePresetId"]
        self.assertEqual(self.voice.path(),old_path)
        self.assertEqual(self.voice.metadata()["transcript"],"New words")
        self.voice.replace({"action":"restore","confirm":True,"expectedRevision":self.voice.metadata()["revision"]})
        self.assertTrue(old_path.is_file())
        self.fail=True
        before=self.voice.metadata()
        with self.assertRaises(VoiceError): self.preset_action("preset-activate",initial)
        self.assertEqual(self.voice.metadata(),before)
        self.assertTrue(old_path.is_file())
        self.fail=False
        self.preset_action("preset-activate",initial)
        self.assertEqual(self.voice.path(),old_path)

    def test_preset_request_validation_and_shared_recording(self):
        initial=self.voice.metadata()["activePresetId"]
        for name in ("","  ","Mikan","mIKAN","x"*65,"bad\nname"):
            with self.assertRaises(VoiceError): self.voice.replace({**self.replacement(),"presetName":name})
        self.assertEqual(len(self.voice.metadata()["presets"]),1)
        with self.assertRaises(VoiceError): self.preset_action("preset-activate","../secret")
        custom=self.voice.replace({**self.replacement(),"presetName":"One"})["activePresetId"]
        path=self.voice.path()
        second=self.voice.replace(self.payload(presetName="Two"))["activePresetId"]
        self.preset_action("preset-activate",initial)
        self.preset_action("preset-delete",custom)
        self.assertTrue(path.is_file())
        self.preset_action("preset-activate",second)
        self.assertEqual(self.voice.path(),path)
        self.preset_action("preset-activate",initial)
        self.preset_action("preset-delete",second)
        self.assertFalse(path.exists())

    def test_presets_preserve_engine_and_roll_back_gpu_failure(self):
        class FakeOmni:
            fail=False
            def available(self): return True
            def render(self,path,transcript,text,steps):
                self.last=(path,transcript,steps)
                if self.fail: raise VoiceError(502,"fixture failure")
                return sample()
        omni=FakeOmni();self.voice.omni=omni
        initial=self.voice.metadata()["activePresetId"]
        self.voice.replace({"action":"engine","confirm":True,"expectedRevision":self.voice.metadata()["revision"],"engine":"omnivoice","steps":24})
        custom=self.voice.replace({**self.replacement(),"presetName":"New"})["activePresetId"]
        path=self.voice.path()
        self.preset_action("preset-activate",initial)
        self.assertEqual(omni.last,(self.original,"Original transcript.",24))
        omni.fail=True
        before=self.voice.metadata()
        with self.assertRaises(VoiceError): self.preset_action("preset-activate",custom)
        self.assertEqual(self.voice.metadata(),before)
        self.assertTrue(path.is_file())
        omni.fail=False
        self.preset_action("preset-activate",custom)
        self.assertEqual(omni.last,(path,"New words",24))
        self.assertEqual(self.voice.metadata()["engine"],"omnivoice")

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
            conn.request("POST","/speak",json.dumps({"text":"Hello"}),headers)
            res=conn.getresponse();self.assertEqual(res.status,200)
            self.assertEqual(res.getheader("X-Mikan-Voice-Engine"),"pocket")
            diagnostics=json.loads(res.getheader("X-Mikan-Voice-Metrics"))
            self.assertEqual(diagnostics["actualEngine"],"pocket")
            self.assertIn("relayElapsedMs",diagnostics)
            res.read()
        finally:
            conn.close();server.shutdown();server.server_close();thread.join()
    def test_engine_selection_steps_fallback_and_persistence(self):
        class FakeOmni:
            fail = False
            def available(self): return True
            def render(self, ref, transcript, text, steps):
                self.last = (ref, transcript, text, steps)
                if self.fail: raise VoiceError(502,"fixture error")
                return sample(9)
        omni=FakeOmni();self.voice.omni=omni
        def selection(engine="omnivoice",steps=16):
            return {"action":"engine","confirm":True,"expectedRevision":self.voice.metadata()["revision"],"engine":engine,"steps":steps}
        self.assertEqual(self.voice.speak("before")[1],"pocket")
        for bad in (7,33,True,16.5):
            with self.assertRaises(VoiceError): self.voice.replace(selection(steps=bad))
        omni.fail=True
        with self.assertRaises(VoiceError): self.voice.replace(selection())
        self.assertEqual(self.voice.metadata()["engine"],"pocket")
        omni.fail=False
        meta=self.voice.replace(selection(steps=24))
        self.assertEqual(meta["engine"],"omnivoice")
        self.assertEqual(meta["steps"],24)
        self.assertEqual(omni.last[3],24)
        self.assertEqual(self.voice.speak("test"),(sample(9),"omnivoice"))
        self.assertEqual(self.voice.last_metrics["actualEngine"],"omnivoice")
        self.assertEqual(self.voice.last_metrics["actualSteps"],24)
        self.assertGreaterEqual(self.voice.last_metrics["synthesisMs"],0)
        omni.fail=True
        self.assertEqual(self.voice.speak("fallback"),(sample(),"pocket-fallback"))
        self.assertEqual(self.voice.last_metrics["fallbackReason"],"synthesis-failed")
        self.assertEqual(self.voice.last_metrics["selectedSteps"],24)
        self.assertIsNone(self.voice.last_metrics["actualSteps"])
        self.assertIn("failedAttemptMs",self.voice.last_metrics)
        self.assertEqual(self.voice.metadata()["engine"],"omnivoice")
        resumed=VoiceReference(self.original,Path("fixture"),8766,omni=omni)
        self.assertEqual(resumed.metadata()["steps"],24)
        # Failed reference change cannot damage the working reference.
        with self.assertRaises(VoiceError): self.voice.replace(self.replacement())
        self.assertEqual(self.voice.path(),self.original)
        self.assertEqual(self.voice.metadata()["steps"],24)
        self.voice.replace(selection("pocket",16))
        self.assertEqual(self.voice.speak("back")[1],"pocket")

    def test_omnivoice_cli_is_one_shot_canonical_pcm_and_private(self):
        root=self.root/"omni";(root/"build").mkdir(parents=True);(root/"models").mkdir()
        for name in ("omnivoice-base-Q8_0.gguf","omnivoice-tokenizer-F32.gguf"):
            (root/"models"/name).write_bytes(b"fixture")
        exe=root/"build/omnivoice-tts"
        exe.write_text("""#!/usr/bin/env python3
import os, sys, wave
from pathlib import Path
a=sys.argv
assert os.environ['GGML_BACKEND']=='Vulkan1'
assert a[a.index('--steps')+1]=='20'
assert Path(a[a.index('--ref-text')+1]).read_text()=='Original transcript.'
assert sys.stdin.read()=='Hello.'
with wave.open(a[a.index('-o')+1], 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000); w.writeframes(b'\\x01\\x00'*2400)
""")
        exe.chmod(0o700)
        engine=OmniVoice(root,"Vulkan1")
        self.assertTrue(engine.available())
        with self.assertRaises(ValueError): OmniVoice(root,"CPU")
        output=engine.render(self.original,"Original transcript.","Hello.",20)
        with wave.open(io.BytesIO(output),"rb") as wav:
            self.assertEqual(wav.getframerate(),24000)
            self.assertEqual(wav.getnframes(),2400)
        exe.write_text("#!/bin/sh\nexit 2\n");exe.chmod(0o700)
        with self.assertRaises(VoiceError): engine.render(self.original,"Original transcript.","Hello.",20)

    def test_original_not_deleted_when_replaced_twice(self):
        self.voice.replace(self.replacement())
        first=self.voice.path()
        self.voice.replace(self.replacement())
        self.assertFalse(first.exists())
        self.assertTrue(self.original.exists())

if __name__ == "__main__":
    unittest.main()
