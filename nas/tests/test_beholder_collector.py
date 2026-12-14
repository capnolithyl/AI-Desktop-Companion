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
    def test_smart_legacy(self):
        text="SMART overall-health self-assessment test result: PASSED\n  5 Reallocated_Sector_Ct 0x0033 200 200 140 Pre-fail Always - 0\n  9 Power_On_Hours 0x0032 062 062 000 Old_age Always - 27977\n194 Temperature_Celsius 0x0022 114 109 000 Old_age Always - 33\n197 Current_Pending_Sector 0x0032 200 200 000 Old_age Always - 3\n198 Offline_Uncorrectable 0x0030 100 253 000 Old_age Offline - 0\n"
        row=c.parse_smart(text,"sdb")
        self.assertEqual((row["status"],row["temperatureC"],row["pending"],row["powerOnHours"]),("passed",33,3,27977))
        self.assertIsNone(row["crcErrors"])
        self.assertIsNone(c.parse_smart("SMART Health Status: OK\nCurrent Drive Temperature: 0 C","sda")["temperatureC"])
        self.assertEqual(c.parse_smart("Device is in STANDBY mode, exit(2)","sda",2)["status"],"standby")
        self.assertEqual(c.parse_smart(text,"sdb",8)["status"],"failed")
        self.assertEqual(c.parse_smart(text,"sdb",4)["status"],"unknown")
        with patch.object(c,"smart_disks",return_value=[row]) as probe:
            cached=c.smart_sample({},1000)
            self.assertEqual(c.smart_sample({"smart":cached},2000),cached)
            c.smart_sample({"smart":cached},301000)
            self.assertEqual(probe.call_count,2)
    def test_smart_dsm_command(self):
        sleeping=c.subprocess.CompletedProcess([],2,stdout="Device is in STANDBY mode, exit(2)")
        with patch.object(c.glob,"glob",return_value=["/sys/block/sdb"]), patch.object(c.os.path,"exists",return_value=True), patch.object(c.subprocess,"run",return_value=sleeping) as run:
            self.assertEqual(c.smart_disks()[0]["status"],"standby")
            self.assertEqual(run.call_count,1)
            self.assertEqual(run.call_args.args[0],["/bin/smartctl","-d","sat","-n","standby","-H","-A","/dev/sdb"])
        with patch.object(c,"smart_disks",return_value=[]) as probe:
            c.smart_sample({"smart":{"sampledAt":1000,"disks":[]}},2000)
            self.assertEqual(probe.call_count,1)
    def test_network(self):
        a=c.net_counters("eth0: 100 0 0 0 0 0 0 0 200 0 0 0 0 0 0 0\n")
        b=c.net_counters("eth0: 300 0 0 0 0 0 0 0 250 0 0 0 0 0 0 0\n")
        self.assertEqual(c.net_rates(a,b,2,["eth0"]),[{"name":"eth0","rxBytesPerSecond":100,"txBytesPerSecond":25}])
        self.assertEqual(c.net_rates(b,a,2,["eth0"]),[])
    def test_volume_descriptions(self):
        raw=json.dumps({"success":True,"data":{"volumes":[{"volume_path":"/volume1","description":" Example's Volume "},{"volume_path":"/volume2","description":"Films & Shows"},{"volume_path":"/volume3","description":" "},{"volume_path":"/volume4","description":"bad\nline"},{"volume_path":"/other","description":"not a volume"}]}})
        expected={"/volume1":"Example's Volume","/volume2":"Films & Shows"}
        self.assertEqual(c.parse_volume_descriptions("[Line 295] Exec WebAPI\n"+raw),expected)
        self.assertEqual(c.parse_volume_descriptions('{"success":false,"error":{"code":101}}'),{})
        self.assertEqual(c.parse_volume_descriptions("invalid"),{})
        with patch.object(c.subprocess,"check_output",return_value=raw) as run:
            self.assertEqual(c.volume_descriptions(),expected)
            self.assertEqual(run.call_args.args[0],["/usr/syno/bin/synowebapi","--exec","api=SYNO.Core.Storage.Volume","method=list","version=1","limit=-1","offset=0","location=internal"])
        with patch.object(c.subprocess,"check_output",side_effect=c.subprocess.TimeoutExpired("synowebapi",4)):
            self.assertEqual(c.volume_descriptions(),{})
        with patch.object(c,"volume_descriptions",return_value=expected), patch.object(c.glob,"glob",return_value=["/volume1","/volume3"]), patch.object(c.os.path,"ismount",return_value=True), patch.object(c.os,"statvfs",return_value=type("V",(),dict(f_blocks=10,f_frsize=1,f_bfree=4))()):
            self.assertEqual(c.volumes(),[{"name":"/volume1","total":10,"used":6,"description":"Example's Volume"},{"name":"/volume3","total":10,"used":6}])
    def test_atomic_write(self):
        with tempfile.TemporaryDirectory() as d:
            p=pathlib.Path(d)/"beholder-health.json"
            c.write_snapshot(p,{"schema":1})
            c.write_snapshot(p,{"schema":2})
            self.assertEqual(json.loads(p.read_text()),{"schema":2})
            self.assertEqual(len(list(pathlib.Path(d).iterdir())),1)
