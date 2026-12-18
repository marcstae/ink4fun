"""Add the second shared Wi-Fi profile over USB. Credentials never go on the command line."""
import argparse
from contextlib import ExitStack
from getpass import getpass
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile
import usb

def second_network(path,ssid,password):
    cfg=json.loads(path.read_text())
    if not cfg.get('wifi') or any('wifi' in cfg[owner] for owner in usb.ASSIGNED.values()):
        raise ValueError("Ein gemeinsames erstes WLAN ist erforderlich.")
    if len(cfg['wifi'])>2:raise ValueError("WLAN-Konfiguration prüfen.")
    cfg['wifi'][1:]=[{"ssid":ssid,"pass":password}]
    usb.check_wifi(cfg['wifi'])
    with NamedTemporaryFile('w',dir=path.parent,delete=False) as tmp:
        json.dump(cfg,tmp,ensure_ascii=False,indent=2)
        tmp.flush()
        os.fsync(tmp.fileno())
    os.replace(tmp.name,path)

def main():
    p=argparse.ArgumentParser(description="WLAN 2 auf beiden eingerichteten Displays speichern")
    p.add_argument("ports",nargs=2)
    args=p.parse_args()
    if not sys.stdin.isatty():p.error("In einem Terminal ausführen, damit das Passwort verborgen bleibt.")
    usb.DATA=Path(".private/online")
    with ExitStack() as stack:
        units={}
        for port in args.ports:
            unit=usb.Device(port,None)
            stack.callback(unit.io.close)
            s=unit.info()
            owner=usb.ASSIGNED[unit.mac]
            if s["owner"]!=owner or not s["networks"] or not s["storage"] or s["power"]!="usb":
                p.error("Beide eingerichteten Displays per USB anschliessen.")
            units[owner]=unit
        if set(units)!=set(usb.ASSIGNED.values()):p.error("Zwei verschiedene Displays anschliessen.")
        proposed=os.environ.get("LOVE_WIFI_NAME","")
        if proposed:print("Vorschlag für Platz 2:",proposed,"· Mit Enter übernehmen oder den Namen korrigieren.")
        ssid=input("Name des zweiten 2,4-GHz-WLANs: ") or proposed
        if not ssid:p.error("Kein WLAN-Name angegeben.")
        password=getpass("WLAN-Passwort: ")
        if password!=getpass("Passwort wiederholen: "):p.error("Passwörter stimmen nicht überein.")
        second_network(usb.DATA/"devices.json",ssid,password)
        for owner,unit in units.items():
            unit.configure(owner)
            if unit.info()["networks"]!=2:raise RuntimeError("Zweites Profil nicht bestätigt.")
        print("Beide Displays haben zwei Profile. Den Empfang am zweiten Ort testen.")

if __name__=="__main__":main()
