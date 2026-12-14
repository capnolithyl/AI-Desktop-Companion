import importlib.util
import json
import pathlib
import tempfile
import unittest

spec=importlib.util.spec_from_file_location("collector",pathlib.Path(__file__).resolve().parents[1]/"collect-beholder.py")
c=importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)

class CollectorTests(unittest.TestCase):
    def test_memory(self):
        self.assertEqual(c.memory("MemTotal: 1000 kB\nMemAvailable: 250 kB\nSwapTotal: 0 kB\nSwapFree: 0 kB\n"),({"total":1024000,"used":768000},{"total":0,"used":0}))
        self.assertEqual(c.memory("MemTotal: 5 kB\n"),(None,None))
    def test_legacy_memory(self):
        text="MemTotal: 1000 kB\nMemFree: 100 kB\nBuffers: 20 kB\nCached: 200 kB  \nSReclaimable: 50 kB\nShmem: 30 kB\n"
        self.assertEqual(c.memory(text)[0],{"total":1024000,"used":675840,"estimated":True})
        self.assertEqual(c.memory(text+"MemAvailable: 250 kB\n")[0],{"total":1024000,"used":768000})
        self.assertIsNone(c.memory("MemTotal: 1000 kB\nMemFree: 200 kB\n")[0])
    def test_raid(self):
        text="Personalities : [raid1]\nmd0 : active raid1 sda1[0] sdb1[1]\n      100 blocks [2/2] [UU]\n\nmd2 : active raid5 sda2[0]\n      100 blocks [3/2] [U_U]\n\nmd3 : inactive sda3[0]\nunused devices: <none>\n"
        self.assertEqual(c.raid(text),[{"name":"md0","state":"healthy"},{"name":"md2","state":"degraded"},{"name":"md3","state":"unknown"}])
    def test_atomic_write(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/"beholder-health.json"
            c.write_snapshot(p,{"schema":1})
            c.write_snapshot(p,{"schema":2})
            self.assertEqual(json.loads(p.read_text()),{"schema":2})
            self.assertEqual(len(list(pathlib.Path(d).iterdir())),1)
