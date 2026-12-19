#!/usr/bin/env python3
"""Keys and releases for ink4fun – adapted from reterminal-e1002-dashboard (see README, "Updates über das Netz").

Every release is encrypted (AES-256-GCM) and signed (ECDSA P-256) on this Mac. The server, Cloudflare
and everything in between only ever see ciphertext; the device decrypts, checks the signature and the
SHA-256 and only then switches to the new firmware.

  keys     ~/.local/share/ink4fun/ota/ (override: OTA_KEY_DIR): signing.pem (never leaves the Mac),
           update.key (AES, also built into the firmware), key_id
  header   writes firmware/ink4fun/ota_build.h (version, keys) for the build; creates keys if missing
  pack     firmware .bin -> fw-<version>.enc + manifest.bin (64-byte signature r||s, then the JSON)
  verify   checks a packed release the way the device does (signature, key, GCM tag, SHA-256)
  publish  verifies the build and activates the encrypted release locally, or over SSH with --target dev
  rotate   new keys (old ones are kept in a dated folder); the device needs them over USB (tools/flash.py)
"""
import argparse
import datetime
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from cryptography.exceptions import InvalidSignature, InvalidTag
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature, encode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

PROJECT = "ink4fun"
BOARD = "reterminal-e1002"
ESP_IMAGE_MAGIC = 0xE9
MAX_IMAGE = 4718592  # app slot of the partition scheme app5M_little24M_32MB
KEYDIR = Path(os.environ.get("OTA_KEY_DIR", "~/.local/share/ink4fun/ota")).expanduser()


def die(msg):
    print(msg, file=sys.stderr)
    sys.exit(1)


def write_private(path, data):
    """Create or replace a file readable only by the owner."""
    tmp = path.with_name(path.name + ".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def ensure_keys():
    if ("OTA_KEY_DIR" not in os.environ and not (KEYDIR / "signing.pem").exists()
            and (Path.home() / ".local/share/eink2love/ota/signing.pem").is_file()):
        die("Zuerst die vorhandenen OTA-Schlüssel nach ~/.local/share/ink4fun/ota übernehmen.")
    KEYDIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    os.chmod(KEYDIR, 0o700)
    names = ("signing.pem", "update.key", "key_id")
    if sum((KEYDIR / name).exists() for name in names) not in (0,3):
        die("Unvollständiger Schlüsselsatz. Bitte Sicherung wiederherstellen.")
    created = False
    if not (KEYDIR / "signing.pem").exists():
        sk = ec.generate_private_key(ec.SECP256R1())
        pem = sk.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                               serialization.NoEncryption())
        write_private(KEYDIR / "signing.pem", pem)
        created = True
    if not (KEYDIR / "update.key").exists():
        write_private(KEYDIR / "update.key", os.urandom(32).hex().encode() + b"\n")
        created = True
    if not (KEYDIR / "key_id").exists():
        write_private(KEYDIR / "key_id", b"1\n")
    if created:
        print(f"Update-Schlüssel angelegt in {KEYDIR} (sicher aufbewahren, nie ins Repo).", file=sys.stderr)


def load_keys():
    for name in ("signing.pem", "update.key", "key_id"):
        p = KEYDIR / name
        if not p.exists():
            die(f"{p} fehlt: zuerst einen Build machen (tools/build.sh legt die Schlüssel an).")
        if p.stat().st_mode & 0o077:
            die(f"{p} ist für andere lesbar: chmod 600 {p}")
    sk = serialization.load_pem_private_key((KEYDIR / "signing.pem").read_bytes(), None)
    if not isinstance(sk, ec.EllipticCurvePrivateKey) or sk.curve.name != "secp256r1":
        die("signing.pem ist kein P-256-Schlüssel")
    aes = bytes.fromhex((KEYDIR / "update.key").read_text().strip())
    if len(aes) != 32:
        die("update.key muss 32 Bytes (64 Hex-Zeichen) enthalten")
    key_id = int((KEYDIR / "key_id").read_text().strip())
    return sk, aes, key_id


def pubkey_bytes(sk):
    return sk.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def c_bytes(b):
    return "{" + ", ".join(f"0x{x:02x}" for x in b) + "}"


def cmd_header(a):
    if not re.fullmatch(r"\d{1,10}", a.version) or int(a.version) >= 2**32:
        die("Version muss eine Zahl unter 2^32 sein (Unix time)")
    if not re.fullmatch(r"[0-9a-f+-]{0,24}", a.git):
        die("ungültiger Git-Stand")
    profile = json.loads((Path(__file__).resolve().parents[1] / "pb/pb_hooks/profile.json").read_text())
    if (profile["sender"] == profile["recipient"] or
            not all(re.fullmatch(r"[a-z][a-z0-9-]{0,23}", profile[k]) for k in ("sender", "recipient")) or
            not re.fullmatch(r"[a-z0-9.-]+", profile["otaHost"])):
        die("Ungültiges Profil.")
    migration = ""
    old = os.environ.get("LOVE_PREVIOUS_ORIGIN")
    if old:
        new = os.environ.get("LOVE_ORIGIN", "")
        if old == new or not all(re.fullmatch(r"https://[a-z0-9][a-z0-9.-]{0,139}", url) for url in (old, new)):
            die("Für den Umzug zwei verschiedene HTTPS-Adressen ohne Pfad angeben.")
        migration = f'#define PREVIOUS_APP_ORIGIN "{old}"\n#define NEW_APP_ORIGIN "{new}"\n'
    ensure_keys()
    sk, aes, key_id = load_keys()
    text = f"""// Generated by tools/ota_tool.py for every build. Do not edit, never commit: contains the update key.
#pragma once
#define FW_VERSION {int(a.version)}UL
#define FW_GIT "{a.git}"
#define E2L_SENDER "{profile['sender']}"
#define E2L_RECIPIENT "{profile['recipient']}"
#define E2L_OTA_BASE "https://{profile['otaHost']}/ink4fun/"
{migration}#define OTA_KEY_ID {key_id}
#define OTA_AES_KEY_BYTES {c_bytes(aes)}
#define OTA_PUBKEY_BYTES {c_bytes(pubkey_bytes(sk))}
"""
    write_private(Path(a.out), text.encode())


def cmd_pack(a):
    if not re.fullmatch(r"[1-9][0-9]{0,9}", a.version) or int(a.version) >= 2**32:
        die("Ungültige Firmwareversion")
    sk, aes, key_id = load_keys()
    image = Path(a.bin).read_bytes()
    if not image or image[0] != ESP_IMAGE_MAGIC:
        die(f"{a.bin} ist kein ESP32-Image")
    if len(image) > MAX_IMAGE:
        die(f"Image zu gross ({len(image)} Bytes, Platz {MAX_IMAGE})")
    version = int(a.version)
    nonce = os.urandom(12)  # random per release: never twice with the same key
    blob = AESGCM(aes).encrypt(nonce, image, None)  # ciphertext || 16-byte tag
    name = f"fw-{version}.enc"
    manifest = {
        "project": PROJECT,
        "board": BOARD,
        "layout": "s3-32-2x480000-v1",
        "version": version,
        "file": name,
        "size": len(image),
        "sha256": hashlib.sha256(image).hexdigest(),
        "nonce": nonce.hex(),
        "key_id": key_id,
        "git": a.git,
        "created": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    body = json.dumps(manifest, separators=(",", ":"), sort_keys=True).encode()
    r, s = decode_dss_signature(sk.sign(body, ec.ECDSA(hashes.SHA256())))
    out = Path(a.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    (out / name).write_bytes(blob)
    (out / "manifest.bin").write_bytes(r.to_bytes(32, "big") + s.to_bytes(32, "big") + body)
    print(f"{name}: {len(image)} Bytes, verschlüsselt mit Schlüssel {key_id}, signiert")


def cmd_verify(a):
    sk, aes, key_id = load_keys()
    d = Path(a.dir)
    raw = (d / "manifest.bin").read_bytes()
    if not 65 <= len(raw) <= 4096:
        die("Falsche Manifestgrösse")
    sig, body = raw[:64], raw[64:]
    der = encode_dss_signature(int.from_bytes(sig[:32], "big"), int.from_bytes(sig[32:], "big"))
    try:
        sk.public_key().verify(der, body, ec.ECDSA(hashes.SHA256()))
    except InvalidSignature:
        die("Signatur ungültig")
    m = json.loads(body)
    if m["project"] != PROJECT or m["board"] != BOARD or m.get("layout") != "s3-32-2x480000-v1":
        die("falsches Projekt oder Board")
    if m["key_id"] != key_id:
        die(f"Schlüssel {m['key_id']} im Manifest, aktuell ist {key_id}")
    if type(m["version"]) is not int or not 0 < m["version"] < 2**32 or m["file"] != f"fw-{m['version']}.enc":
        die("ungültiger Dateiname")
    blob = (d / m["file"]).read_bytes()
    if not 0 < m["size"] <= MAX_IMAGE or len(blob) != m["size"] + 16:
        die("Grösse passt nicht zum Manifest")
    try:
        image = AESGCM(aes).decrypt(bytes.fromhex(m["nonce"]), blob, None)
    except InvalidTag:
        die("Entschlüsselung fehlgeschlagen (GCM-Tag)")
    if hashlib.sha256(image).hexdigest() != m["sha256"]:
        die("SHA-256 passt nicht")
    if a.bin and Path(a.bin).read_bytes() != image:
        die("entschlüsseltes Image weicht vom Build ab")
    print(f"Prüfung ok: Version {m['version']}, {m['size']} Bytes, Schlüssel {key_id}")
    return raw, blob


def cmd_publish(a):
    raw, blob = cmd_verify(a)
    if a.target == "dev":
        cmd = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", "dev",
               f"cd docker-data/ink4fun && python3 deploy/receive.py {len(raw)}"]
    else:
        cmd = [sys.executable, Path(__file__).resolve().parents[1] / "deploy/receive.py", str(len(raw))]
    subprocess.run(cmd, input=raw + blob, check=True, timeout=150)
    print(f"Verschlüsseltes Update bereit ({a.target}).")


def cmd_rotate(a):
    sk, aes, key_id = load_keys()
    old = KEYDIR / ("alt-" + datetime.datetime.now().strftime("%Y%m%d-%H%M%S"))
    old.mkdir(mode=0o700)
    for name in ("signing.pem", "update.key", "key_id"):
        os.replace(KEYDIR / name, old / name)
    ensure_keys()
    write_private(KEYDIR / "key_id", f"{key_id + 1}\n".encode())
    print(f"Neue Schlüssel (Nr. {key_id + 1}); die alten liegen in {old}.")
    print("Das Gerät kennt sie erst nach dem nächsten Flashen per USB: tools/flash.py")


def cmd_show(a):
    sk, aes, key_id = load_keys()
    print(f"Schlüsselordner: {KEYDIR}")
    print(f"Schlüssel-Nr.:   {key_id}")
    print(f"Signatur (öffentlich, SHA-256): {hashlib.sha256(pubkey_bytes(sk)).hexdigest()[:16]}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    h = sub.add_parser("header")
    h.add_argument("--version", required=True)
    h.add_argument("--git", default="")
    h.add_argument("--out", required=True)
    k = sub.add_parser("pack")
    k.add_argument("--bin", required=True)
    k.add_argument("--version", required=True)
    k.add_argument("--git", default="")
    k.add_argument("--out-dir", required=True)
    v = sub.add_parser("verify")
    v.add_argument("--dir", required=True)
    v.add_argument("--bin")
    u = sub.add_parser("publish")
    u.add_argument("--dir", default=".build/release")
    u.add_argument("--bin", default=".build/fw/ink4fun.ino.bin")
    u.add_argument("--target", choices=("local","dev"), default="local")
    sub.add_parser("rotate")
    sub.add_parser("show")
    a = p.parse_args()
    {"header": cmd_header, "pack": cmd_pack, "verify": cmd_verify, "publish": cmd_publish,
     "rotate": cmd_rotate, "show": cmd_show}[a.cmd](a)


if __name__ == "__main__":
    main()
