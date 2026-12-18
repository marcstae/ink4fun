"""Read and verify the whole E1002, never overwrite a completed backup."""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ESP = os.environ.get("ESPTOOL", str(Path.home() / "Library/Arduino15/packages/esp32/tools/esptool_py/5.3.1/esptool"))
STORE = Path.home() / ".local/share/eink2love"
SIZE = 32 << 20

def probe(port, mac, command, *args, baud=115200, retries=3):
    for _ in range(retries):
        result = subprocess.run([ESP, "--chip", "esp32s3", "--port", port, "--baud", str(baud), "--after", "no-reset", command, *map(str,args)], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=155)
        if result.returncode == 0:
            normalized = result.stdout.lower().replace(":", "")
            if not re.search(r"mac\s+" + re.escape(mac) + r"\b", normalized):
                raise SystemExit("Wrong MAC, refusing to continue")
            return result.stdout
        if "verify failed" in result.stdout.lower() or "digest does not match" in result.stdout.lower():
            break
    raise RuntimeError(result.stdout[-400:])

def check(port, mac):
    if not re.fullmatch(r"[0-9a-f]{12}",mac): raise ValueError("Use 12 lowercase hex digits")
    ident = probe(port, mac, "flash-id")
    security = probe(port, mac, "get-security-info")
    if any(s not in ident for s in ["Detected flash size: 32MB", "ESP32-S3", "PSRAM 8MB"]): raise SystemExit("Unexpected board")
    if any(s not in security for s in ["Secure Boot: Disabled", "Flash Encryption: Disabled"]): raise SystemExit("Protected flash")
    return ident + security

def backup(port, mac):
    os.umask(0o077)
    info = check(port, mac)
    dest=STORE/"backups"/mac
    dest.mkdir(exist_ok=True,parents=True,mode=0o700)
    image = dest/"factory.bin"
    if image.exists(): raise SystemExit("Already backed up: "+str(image))
    (dest/"chip.txt").write_text(info)
    part = dest/"factory.partial"
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        chunk=1<<20
        blank=Path(tmp)/"empty"
        blank.write_bytes(b'\xff'*chunk)
        start=part.stat().st_size if part.exists() else 0
        if start%chunk or start>SIZE: raise ValueError("Incomplete chunk")
        with part.open("ab") as file:
            for addr in range(start,SIZE,chunk):
                try:
                    probe(port,mac,"verify-flash",hex(addr),blank,retries=1)
                    data=blank.read_bytes()
                except RuntimeError:
                    out=Path(tmp)/"read"
                    for baud in (460800,230400,115200):
                        try:
                            probe(port,mac,"read-flash","--no-progress",hex(addr),hex(chunk),out,baud=baud,retries=2)
                            data=out.read_bytes()
                            if len(data)!=chunk: raise RuntimeError("Short read")
                            break
                        except RuntimeError:
                            if baud==115200: raise
                file.write(data)
                file.flush()
                print(port,(addr+chunk)//chunk,"/ 32 MiB",flush=True)
            os.fsync(file.fileno())
    if part.stat().st_size!=SIZE: raise ValueError("Bad length")
    print("Comparing full dump to device",flush=True)
    probe(port,mac,"verify-flash",0,part)
    digest=hashlib.sha256(part.read_bytes()).hexdigest()
    (dest/"SHA256SUMS").write_text(digest+"  factory.bin\n")
    part.rename(image)
    print("Verified",image,digest,flush=True)

if __name__=="__main__": backup(*sys.argv[1:])
