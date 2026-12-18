"""Write only to an explicitly chosen ESP whose full backup was verified."""
import argparse
import hashlib
import subprocess
import sys
from pathlib import Path
from backup import ESP, STORE, SIZE, check

root=Path(__file__).resolve().parents[1]
fw=root/".build/fw"
def backup_path(mac):
    dest=STORE/"backups"/mac
    file=dest/"factory.bin"
    if not file.is_file() or file.stat().st_size!=SIZE:
        raise ValueError("32-MiB-Sicherung fehlt")
    if hashlib.sha256(file.read_bytes()).hexdigest() != (dest/"SHA256SUMS").read_text().split()[0]:
        raise ValueError("Sicherung beschädigt")
    return file

def flash(mode,port,mac):
    backup=backup_path(mac)
    if mode=="restore":
        files=["0x0",backup]
    else:
        image=fw/"eink2love.ino.bin"
        subprocess.run([sys.executable,root/"tools/ota_tool.py","verify","--dir",root/".build/release","--bin",image],check=True)
        if not (0<image.stat().st_size<=0x480000):raise ValueError("Ungültige Firmwaregrösse")
        files=["0x0",fw/"eink2love.ino.bootloader.bin","0x8000",fw/"eink2love.ino.partitions.bin",
               "0xe000",Path.home()/"Library/Arduino15/packages/esp32/hardware/esp32/4.0.0/tools/partitions/boot_app0.bin",
               "0x10000",image]
    for image in files[1::2]:
        if not image.is_file():raise FileNotFoundError(image)
    # Only 'install' initializes the data partitions. Subsequent USB updates preserve the setup.
    for baud in (460800,230400,115200):
        check(port,mac)
        args=[ESP,"--port",port,"--chip","esp32s3","--baud",str(baud),"write-flash","--no-progress"]
        if mode=="install":args.append("--erase-all")
        result=subprocess.run(args+list(map(str,files)))
        if result.returncode==0:return
    raise SystemExit("USB-Übertragung fehlgeschlagen. Sicherung bleibt erhalten.")

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("mode",choices=("install","update","restore"))
    parser.add_argument("port");parser.add_argument("mac")
    a=parser.parse_args()
    flash(a.mode,a.port,a.mac)
