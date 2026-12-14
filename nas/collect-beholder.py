#!/usr/bin/env python3
"""One-shot read-only DSM host collector. No third-party dependencies."""
import argparse
import glob
import json
import os
import re
import sys
import stat
import subprocess
import tempfile
import time

def read(path):
    with open(path, encoding="utf-8") as stream:
        return stream.read()

def attempt(fn):
    try:
        return fn()
    except (OSError, ValueError, IndexError, KeyError, subprocess.SubprocessError):
        return None

def ticks(text):
    fields = text.splitlines()[0].split()
    n = [int(v) for v in fields[1:9]]
    return sum(n), n[3] + (n[4] if len(n)>4 else 0)

def cpu():
    a, i = ticks(read("/proc/stat"))
    time.sleep(.25)
    b, j = ticks(read("/proc/stat"))
    return round(100*(b-a-j+i)/(b-a),1) if b>a and 0<=j-i<=b-a else None

def memory(text):
    fields = {}
    for line in text.splitlines():
        m = re.match(r"^(\w+):\s+(\d+)\s+kB\s*$", line)
        if m:
            fields[m[1]] = int(m[2])*1024
    def pair(total, free):
        t, f = fields.get(total), fields.get(free)
        return {"total":t,"used":t-f} if t is not None and f is not None and 0<=f<=t else None
    mem = pair("MemTotal","MemAvailable")
    total = fields.get("MemTotal")
    if "MemAvailable" not in fields and total and all(k in fields for k in ("MemFree","Buffers","Cached")):
        available = fields["MemFree"]+fields["Buffers"]+fields["Cached"]+fields.get("SReclaimable",0)-fields.get("Shmem",0)
        mem = {"total":total,"used":total-max(0,min(total,available)),"estimated":True}
    return mem, pair("SwapTotal","SwapFree")

def raid(text):
    result = []
    for block in re.split(r"\n(?=\S)", text):
        m = re.match(r"^(md\d+)\s*:\s*(.*)", block)
        if not m:
            continue
        count = re.search(r"\[(\d+)/(\d+)\]", block)
        bits = re.search(r"\[([U_]+)\]", block)
        if "inactive" in m.group(2):
            state = "unknown"
        elif (count and count[1]!=count[2]) or (bits and "_" in bits[1]):
            state = "degraded"
        elif re.search(r"\b(?:recovery|resync|reshape|check)\s*=", block):
            state = "recovering"
        elif count and bits and int(count[1])==len(bits[1]) and set(bits[1])=={"U"}:
            state = "healthy"
        else:
            state = "unknown"
        result.append({"name":m[1],"state":state})
    return result[:32]

def parse_volume_descriptions(text):
    # synowebapi can prefix JSON with a diagnostic line on older DSM.
    if not isinstance(text,str) or len(text)>262144:
        return {}
    start=re.search(r"(?m)^\s*\{",text)
    if not start:
        return {}
    try:
        value,_=json.JSONDecoder().raw_decode(text[start.start():].lstrip())
    except ValueError:
        return {}
    if not isinstance(value,dict) or value.get("success") is not True:
        return {}
    data=value.get("data")
    rows=data.get("volumes") if isinstance(data,dict) else None
    if not isinstance(rows,list):
        return {}
    result={}
    for row in rows[:32]:
        if not isinstance(row,dict):
            continue
        path,desc=row.get("volume_path"),row.get("description")
        if not isinstance(path,str) or not re.fullmatch(r"/volume\d+",path) or not isinstance(desc,str):
            continue
        desc=desc.strip()
        if desc and all(ch.isprintable() for ch in desc):
            result[path]=desc[:100]
    return result

def volume_descriptions():
    try:
        out=subprocess.check_output(
            ["/usr/syno/bin/synowebapi","--exec","api=SYNO.Core.Storage.Volume",
             "method=list","version=1","limit=-1","offset=0","location=internal"],
            stderr=subprocess.DEVNULL,timeout=4,encoding="utf-8",errors="replace")
        return parse_volume_descriptions(out)
    except (OSError,subprocess.SubprocessError,UnicodeError):
        return {}

def volumes():
    items = []
    descriptions = volume_descriptions()
    for path in sorted(glob.glob("/volume[0-9]*")):
        if re.fullmatch(r"/volume\d+",path) and os.path.ismount(path):
            v = attempt(lambda: os.statvfs(path))
            if v is not None:
                row={"name":path,"total":v.f_blocks*v.f_frsize,"used":(v.f_blocks-v.f_bfree)*v.f_frsize}
                if path in descriptions:
                    row["description"]=descriptions[path]
                items.append(row)
    return items[:32]

def docker_executable():
    # DSM sudo and scheduled tasks need not inherit the interactive shell's PATH.
    for path in ("/usr/local/bin/docker", "/usr/bin/docker", "/bin/docker",
                 "/var/packages/ContainerManager/target/usr/bin/docker"):
        if os.path.isfile(path) and os.access(path, os.X_OK):
            return path
    return None

def parse_containers(text):
    result = []
    for line in text.splitlines():
        fields = line.split("\t", 2)
        if len(fields) != 3:
            continue
        n, state, status = fields
        if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}", n):
            continue
        if state not in ("running","exited","paused","restarting","created","dead","removing"):
            state = "unknown"
        health = "unknown"
        for val in ("unhealthy","healthy","starting"):
            if "("+val+")" in status or "(health: "+val+")" in status:
                health = val
                break
        result.append({"name":n,"state":state,"health":health})
    if text.strip() and not result:
        return None
    # Prefer active services if there are more containers than the API's limit.
    result.sort(key=lambda row: (row["state"] not in ("running","restarting","paused"),row["name"].lower()))
    return result[:32]

def containers():
    exe = docker_executable()
    if not exe:
        print("Beholder collector: Docker executable unavailable", file=sys.stderr)
        return None
    try:
        out = subprocess.check_output(
            [exe,"ps","-a","--format","{{.Names}}\t{{.State}}\t{{.Status}}"],
            stderr=subprocess.DEVNULL,timeout=15,text=True)
    except subprocess.TimeoutExpired:
        print("Beholder collector: Docker inventory timed out", file=sys.stderr)
        return None
    except (OSError, subprocess.SubprocessError, UnicodeError):
        print("Beholder collector: Docker inventory command failed", file=sys.stderr)
        return None
    result = parse_containers(out)
    if result is None:
        print("Beholder collector: Docker inventory format unrecognized", file=sys.stderr)
    return result

def parse_smart(text, name, code=0):
    result = {"name":name,"status":"unknown","temperatureC":None,"powerOnHours":None,
              "reallocated":None,"pending":None,"uncorrectable":None,"crcErrors":None}
    if re.search(r"Device is in (?:STANDBY|SLEEP) mode",text,re.I):
        result["status"] = "standby"
        return result
    m = re.search(r"SMART (?:overall-health self-assessment test result|Health Status):\s*(\S+)",text,re.I)
    if m:
        word = m[1].upper()
        if word in ("PASSED","OK"):
            result["status"] = "passed"
        elif word.startswith("FAIL") or word in ("BAD",):
            result["status"] = "failed"
    if code >= 0 and code & 24:
        result["status"] = "failed"
    elif code < 0 or code & 7:
        result["status"] = "unknown"
    keys = {5:"reallocated",9:"powerOnHours",197:"pending",198:"uncorrectable",199:"crcErrors"}
    temperatures = {}
    for line in text.splitlines():
        fields = line.split()
        if len(fields)<10 or not fields[0].isdigit() or not fields[2].startswith("0x") or not fields[9].isdigit():
            continue
        ident, value = int(fields[0]), int(fields[9])
        if ident in keys:
            result[keys[ident]] = value
        if ident in (190,194) and 0<value<=100:
            temperatures[ident] = value
    result["temperatureC"] = temperatures.get(194,temperatures.get(190))
    if result["temperatureC"] is None:
        m = re.search(r"Current Drive Temperature:\s*(\d+)\s*C",text)
        if m and 0<int(m[1])<=100:
            result["temperatureC"] = int(m[1])
    return result

def smart_disks():
    # DS916+ SATA devices, never partitions, md arrays or device names from JSON.
    names = [os.path.basename(p) for p in sorted(glob.glob("/sys/block/sd[a-z]"))
             if os.path.exists(os.path.join(p,"device"))][:4]
    result = []
    for name in names:
        row = parse_smart("",name)
        for mode in ("sat","auto"):
            try:
                proc = subprocess.run(["/bin/smartctl","-d",mode,"-n","standby","-H","-A","/dev/"+name],
                    stdout=subprocess.PIPE,stderr=subprocess.STDOUT,encoding="utf-8",errors="replace",timeout=4)
                candidate = parse_smart(proc.stdout,name,proc.returncode)
                if proc.returncode & 1 and "INVALID ARGUMENT" in proc.stdout.upper():
                    print("Beholder collector: SMART argument rejected for "+name, file=sys.stderr)
                row = candidate
                if row["status"] in ("standby","failed") or (row["status"]=="passed" and any(row[k] is not None for k in ("temperatureC","pending","powerOnHours"))):
                    break
            except (OSError,subprocess.SubprocessError):
                continue
        result.append(row)
    return result

def net_counters(text):
    result = {}
    for line in text.splitlines():
        if ":" not in line:
            continue
        name, raw = line.split(":",1)
        name = name.strip()
        fields = raw.split()
        if re.fullmatch(r"[A-Za-z0-9_.-]{1,32}",name) and len(fields)>=16 and fields[0].isdigit() and fields[8].isdigit():
            result[name] = (int(fields[0]),int(fields[8]))
    return result

def net_rates(first, second, seconds, interfaces):
    if seconds<=0:
        return None
    rows = []
    for name in sorted(interfaces)[:16]:
        a,b = first.get(name),second.get(name)
        if a is None or b is None or any(y<x for x,y in zip(a,b)):
            continue
        rows.append({"name":name,"rxBytesPerSecond":round((b[0]-a[0])/seconds),
                     "txBytesPerSecond":round((b[1]-a[1])/seconds)})
    return rows

def network():
    # Only physical interfaces; do not sum bridge/VPN/veth traffic twice.
    interfaces = [os.path.basename(p) for p in glob.glob("/sys/class/net/*") if os.path.exists(os.path.join(p,"device"))]
    a = net_counters(read("/proc/net/dev"))
    t = time.monotonic()
    time.sleep(1)
    b = net_counters(read("/proc/net/dev"))
    return net_rates(a,b,time.monotonic()-t,interfaces)

def previous_snapshot(path):
    if not path:
        return {}
    try:
        fd = os.open(path,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        with os.fdopen(fd,"rb") as stream:
            if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                return {}
            raw = stream.read(65537)
        value = json.loads(raw) if len(raw)<=65536 else None
        return value if isinstance(value,dict) and value.get("schema")==1 else {}
    except (OSError,ValueError):
        return {}

def smart_sample(previous, now):
    cached = previous.get("smart")
    if isinstance(cached,dict) and cached.get("probeRevision")==2 and type(cached.get("sampledAt")) is int and isinstance(cached.get("disks"),list) and 0<=now-cached["sampledAt"]<300000:
        return cached
    return {"probeRevision":2,"sampledAt":now,"disks":smart_disks()}

def collect(include_docker=False, previous=None):
    mem, swap = attempt(lambda: memory(read("/proc/meminfo"))) or (None,None)
    now = int(time.time()*1000)
    return {"schema":1,"sampledAt":now,"cpuPercent":attempt(cpu),
            "network":attempt(network),"smart":attempt(lambda:smart_sample(previous or {},now)),
            "memory":mem,"swap":swap,"uptimeSeconds":attempt(lambda:int(float(read("/proc/uptime").split()[0]))),
            "volumes":attempt(volumes),"raid":attempt(lambda:raid(read("/proc/mdstat"))),
            "containers":attempt(containers) if include_docker else None}

def write_snapshot(path, data):
    folder = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(prefix=".beholder-health-",dir=folder)
    try:
        with os.fdopen(fd,"w",encoding="utf-8") as stream:
            json.dump(data,stream,separators=(",",":"))
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
            os.fchmod(stream.fileno(),0o644)
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

if __name__=="__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output",help="Existing private Mikan data directory / beholder-health.json; omit for stdout")
    parser.add_argument("--docker",action="store_true",help="Optional read-only inventory; requires existing Docker access")
    args=parser.parse_args()
    data=collect(args.docker,previous_snapshot(args.output))
    if args.output:
        write_snapshot(args.output,data)
    else:
        print(json.dumps(data,indent=2))
