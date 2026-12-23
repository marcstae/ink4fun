"""Source package for the docker-data/ink4fun directory on dev. Never include live state."""
import hashlib
import json
from pathlib import Path
import tarfile

root=Path(__file__).resolve().parents[1]
files={root/name for name in [
    "Dockerfile",".dockerignore","compose.yaml","package.json","package-lock.json",
    "tools/profile.mjs","tools/shared-calendar.mjs","pb/pb_hooks/profile.json","pb/pb_hooks/profile.example.json",
    "tsconfig.json","next.config.mjs","pb/Dockerfile","pb/.dockerignore",
    "models/u2netp.onnx","models/LICENSE","models/README.md","public/widget-fonts.txt",
    "output/tiere/cloud.png","output/tiere/sun.png","output/tiere/rain.png","output/tiere/snow.png",
    "deploy/ota.mjs","deploy/receive.py","deploy/config.example","deploy/compose.dev.yaml",
]}
for pattern in ("src/**/*.ts","src/**/*.tsx","src/**/*.mjs","src/**/*.css",
                "public/icon*.png","public/icon.svg","public/favicon.svg","public/otter.webp","public/offline.html","public/sw.js",
                "pb/pb_hooks/*.js","pb/pb_migrations/*.js"):
    files.update(root.glob(pattern))
profile=json.loads((root/"pb/pb_hooks/profile.json").read_text())
library=profile["library"]
if library not in ("starter","bibliothek"):raise SystemExit("Stickerordner prüfen")
stickers=[f for ext in ("png","webp") for f in root.glob(f"output/{library}/[0-9][0-9]-*.{ext}")]
if sorted(int(f.name[:2]) for f in stickers)!=list(range(1,len(profile["stickers"])+1)):
    raise SystemExit("Zu jedem Eintrag im Profil gehört genau eine Stickerdatei.")
files.update(stickers)
if any(not f.is_file() or f.resolve()!=f or f.stat().st_nlink!=1 for f in files):
    raise SystemExit("Fehlende Datei oder verknüpfter Pfad im Paket")
out=root/".build/ink4fun.tar.gz"
out.parent.mkdir(exist_ok=True)
with tarfile.open(out,"w:gz") as bundle:
    for f in sorted(files):
        data=bundle.gettarinfo(str(f),arcname=str(f.relative_to(root)))
        data.uid=data.gid=0
        data.uname=data.gname=""
        data.mode=0o644
        with f.open("rb") as src:
            bundle.addfile(data,src)
with tarfile.open(out) as bundle:
    assert set(bundle.getnames())=={str(f.relative_to(root)) for f in files}
    for member in bundle:
        assert member.isfile() and bundle.extractfile(member).read()==(root/member.name).read_bytes()
print(len(files),"Dateien ·",out.name,"· SHA-256",hashlib.sha256(out.read_bytes()).hexdigest())
