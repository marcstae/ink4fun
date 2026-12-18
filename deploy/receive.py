"""SSH stdin from ota_tool.py. No signing or decryption key on the host."""
import fcntl
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile

count = int(sys.argv[1])
if not 65 <= count <= 4096:
    sys.exit("Ungültige Manifestgrösse")
raw = sys.stdin.buffer.read(count)
meta = json.loads(raw[64:])
version = meta["version"]
if (meta["project"] != "eink2love" or meta["board"] != "reterminal-e1002"
        or type(version) is not int or not 0 < version < 2**32
        or meta["file"] != f"fw-{version}.enc" or not 0 < meta["size"] <= 0x480000):
    sys.exit("Ungültiges Paket")
image = sys.stdin.buffer.read(meta["size"] + 17)
if len(raw) != count or len(image) != meta["size"] + 16:
    sys.exit("Übertragung unvollständig")

def activate(file, data):
    with NamedTemporaryFile(dir=file.parent, delete=False) as temp:
        temp.write(data)
        temp.flush()
        os.fsync(temp.fileno())
    os.replace(temp.name, file)

folder = Path("releases")
folder.mkdir(mode=0o700, exist_ok=True)
manifest = folder / "manifest.bin"
firmware = folder / meta["file"]
with (folder / ".lock").open("a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    if manifest.exists():
        old = manifest.read_bytes()
        if old != raw and json.loads(old[64:])["version"] >= version:
            sys.exit("Die Version auf dem Server ist gleich oder neuer.")
    if firmware.exists() and firmware.read_bytes() != image:
        sys.exit("Versionsnummer bereits vergeben.")
    activate(firmware, image)
    activate(manifest, raw)
