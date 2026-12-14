#!/usr/bin/env python3
"""One-shot read-only DSM host collector. No third-party dependencies."""
import argparse
import glob
import json
import os
import re
import shutil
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

def volumes():
    items = []
    for path in sorted(glob.glob("/volume[0-9]*")):
        if re.fullmatch(r"/volume\d+",path) and os.path.ismount(path):
            v = attempt(lambda: os.statvfs(path))
            if v is not None:
                items.append({"name":path,"total":v.f_blocks*v.f_frsize,"used":(v.f_blocks-v.f_bfree)*v.f_frsize})
    return items[:32]

def containers():
    exe = shutil.which("docker")
    if not exe:
        return None
    out = subprocess.check_output([exe,"ps","-a","--format","{{json .}}"],stderr=subprocess.DEVNULL,timeout=8,text=True)
    result = []
    for line in out.splitlines()[:32]:
        row = json.loads(line)
        n = row.get("Names","")
        if not re.fullmatch(r"[A-Za-z0-9_.-]{1,100}",n):
            continue
        status = row.get("Status","")
        health = "unknown"
        for val in ("unhealthy","healthy","starting"):
            if "("+val+")" in status or "(health: "+val+")" in status:
                health = val
                break
        result.append({"name":n,"state":row.get("State","unknown"),"health":health})
    return result

def collect(include_docker=False):
    mem, swap = attempt(lambda: memory(read("/proc/meminfo"))) or (None,None)
    return {"schema":1,"sampledAt":int(time.time()*1000),"cpuPercent":attempt(cpu),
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
    data=collect(args.docker)
    if args.output:
        write_snapshot(args.output,data)
    else:
        print(json.dumps(data,indent=2))
