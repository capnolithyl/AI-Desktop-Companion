import importlib.util
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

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
    def test_docker_inventory(self):
        raw = "nas-mikan-1\trunning\tUp 2 days (healthy)\nold\texited\tExited (0) 11 days ago\nbad name\trunning\tUp 1 hour\nhindsight-local\trunning\tUp 2 days\nbroken\trunning\tUp 1 minute (unhealthy)\n"
        expected = [
            {"name":"broken","state":"running","health":"unhealthy"},
            {"name":"hindsight-local","state":"running","health":"unknown"},
            {"name":"nas-mikan-1","state":"running","health":"healthy"},
            {"name":"old","state":"exited","health":"unknown"}]
        self.assertEqual(c.parse_containers(raw),expected)
        self.assertEqual(c.parse_containers(""),[])
        self.assertIsNone(c.parse_containers("not a tab-delimited row"))
        with patch.object(c,"docker_executable",return_value="/usr/local/bin/docker"), patch.object(c.subprocess,"check_output",return_value=raw) as run:
            self.assertEqual(c.containers(),expected)
            self.assertEqual(run.call_args.args[0],["/usr/local/bin/docker","ps","-a","--format","{{.Names}}\t{{.State}}\t{{.Status}}"])
            self.assertEqual(run.call_args.kwargs["timeout"],15)
    def test_docker_failure(self):
        with patch.object(c,"docker_executable",return_value=None), patch.object(c.sys,"stderr"):
            self.assertIsNone(c.containers())
        with patch.object(c,"docker_executable",return_value="/usr/local/bin/docker"), patch.object(c.subprocess,"check_output",side_effect=c.subprocess.TimeoutExpired("docker",15)), patch.object(c.sys,"stderr"):
            self.assertIsNone(c.containers())
    def test_atomic_write(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/"beholder-health.json"
            c.write_snapshot(p,{"schema":1})
            c.write_snapshot(p,{"schema":2})
            self.assertEqual(json.loads(p.read_text()),{"schema":2})
            self.assertEqual(len(list(pathlib.Path(d).iterdir())),1)
