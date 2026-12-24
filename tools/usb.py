"""Authenticated app relay over the two physical USB cables, and offline provisioning."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import termios
import time
from urllib import request
from urllib.error import HTTPError, URLError
import serial

DATA=Path(os.environ.get("LOVE_DIR",".private"))
BASE=os.environ.get("LOCAL_APP","http://127.0.0.1:3240")
assignments=Path(".private/displays.json")
ASSIGNED=json.loads(assignments.read_text()) if assignments.is_file() else {}
if ASSIGNED:
    profile=json.loads((Path(__file__).resolve().parents[1]/"pb/pb_hooks/profile.json").read_text())
    if (len(ASSIGNED)!=2 or any(not re.fullmatch(r"[0-9a-f]{12}",mac) for mac in ASSIGNED)
        or set(ASSIGNED.values())!={profile["sender"],profile["recipient"]}):
        raise ValueError("In .private/displays.json beide Displays eindeutig zuordnen.")
if not re.fullmatch(r"http://(127\.0\.0\.1|localhost):\d+",BASE):
    raise ValueError("USB-Relay nur lokal betreiben")

def check_wifi(wifi):
    if len(wifi)>2:raise ValueError("Höchstens zwei Netze")
    for profile in wifi:
        ssid,password=profile['ssid'],profile['pass']
        if not 1<=len(ssid.encode())<=32 or not 8<=len(password.encode())<=63 or "\0" in ssid+password:
            raise ValueError("WLAN-Daten prüfen")
    if len(wifi)==2 and wifi[0]==wifi[1]:
        raise ValueError("Dieses WLAN ist bereits im ersten Platz gespeichert.")

class Device:
    def __init__(self,port,mac):
        self.mac=mac
        self.io=serial.Serial(baudrate=115200,timeout=.5,write_timeout=4,exclusive=True)
        self.io.dtr=False;self.io.rts=False
        self.io.port=port;self.io.open()
        # macOS pulses RTS on some CH34x ports. Finish the boot banner before the first request.
        time.sleep(.85)
    def send(self,cmd,**values):
        self.io.write(("!"+json.dumps(dict(cmd=cmd,mac=self.mac,**values),separators=(',',':'),ensure_ascii=False)+"\n").encode())
    def reply(self,timeout=10,*,info=False,updating_from=None):
        until=time.monotonic()+timeout
        while time.monotonic()<until:
            line=self.io.readline().decode(errors="replace").strip()
            if "E2L " in line:
                answer=line.split("E2L ",1)[1]
                # A slow Wi-Fi poll can delay both replies to a retried status request.
                if answer.startswith("{") and not info:
                    # The automatic WLAN check can reboot before the USB command is read.
                    if updating_from is not None:
                        try:boot=json.loads(answer)
                        except json.JSONDecodeError:continue
                        if boot.get("mac")==self.mac and boot.get("version") and boot["version"]!=updating_from:
                            return "reboot"
                    continue
                return answer
            if line.startswith("Panel "):print(line,flush=True)
        raise TimeoutError("Keine Antwort. Gerät per Taste wecken.")
    def info(self):
        for limit in (3,70):
            self.io.reset_input_buffer()
            self.send("info")
            try:
                data=json.loads(self.reply(limit,info=True))
                break
            except TimeoutError:
                if limit==70:raise
        if self.mac is None and data["mac"] in ASSIGNED:self.mac=data["mac"]
        if data["mac"]!=self.mac:raise ValueError("Falsches Display")
        return data
    def configure(self,owner):
        status=self.info()
        if ASSIGNED.get(self.mac)!=owner:raise ValueError("Die Gerätekennung passt nicht zur Person")
        if not status['storage'] or status['psram']<7400000:raise ValueError("Speicher nicht bereit")
        cfg=json.loads((DATA/'devices.json').read_text())
        entry=cfg.get(owner,{})
        wifi=entry.get('wifi',cfg.get('wifi',[]))
        check_wifi(wifi)
        host=cfg.get("host","").rstrip("/")
        if host and (len(host)>150 or not re.fullmatch(r"https://[a-z0-9.-]+(:\d{1,5})?",host)):raise ValueError("HTTPS-Adresse prüfen")
        client,secret=entry.get("client",""),entry.get("secret","")
        if bool(client)!=bool(secret) or any(not re.fullmatch(r"[!-~]{0,256}",v) for v in (client,secret)):
            raise ValueError("Cloudflare-Zugang unvollständig")
        self.send("configure",owner=owner,key=token(owner),wifi=wifi,host=host,client=entry.get("client",""),secret=entry.get("secret",""))
        if self.reply()!="saved":raise RuntimeError("Konfiguration nicht bestätigt")
        print("Gespeichert:",owner,len(wifi),"WLAN(s)",flush=True)
    def panel_check(self):
        before=self.info()
        if before["power"]!="usb" or before["changesLeft"]<2 or not before["hash"] or before["pending"] or before["paused"]:
            raise ValueError("USB-Strom, ein bestätigtes Bild und zwei freie Wechsel erforderlich.")
        self.send("panel-check")
        if self.reply(150)!="shown":raise RuntimeError("Erneuter Bildwechsel nicht bestätigt.")
        if self.info()["hash"]!=before["hash"]:raise RuntimeError("Während des Tests hat sich das Bild geändert.")
        print("Panel bestätigt, Bild unverändert.")
    def ota_check(self,folder):
        status=self.info()
        if status["power"]!="usb":raise ValueError("Bitte USB-Strom anschliessen")
        raw=(folder/"manifest.bin").read_bytes()
        if not 64<len(raw)<=4096:raise ValueError("Ungültige Manifestgrösse")
        manifest=json.loads(raw[64:])
        name=manifest["file"]
        if not re.fullmatch(r"fw-[0-9]{1,10}\.enc",name):raise ValueError("Kein Firmwarepaket")
        data=(folder/name).read_bytes()
        if not 16<len(data)<=0x480000+16:raise ValueError("Paket zu gross")
        for damaged in (True,False):
            self.send("ota-check",size=len(raw))
            if self.reply()!="ready":raise ValueError("Firmware nicht prüfbereit")
            self.io.write(bytes([raw[0]^1])+raw[1:] if damaged else raw)
            answer=self.reply()
            if damaged:
                if answer!="rejected":raise RuntimeError("Defekte Signatur nicht abgewiesen")
                print("Defekte Signatur abgewiesen.",flush=True)
            elif answer!="stream "+str(len(data)):raise ValueError("Manifest nicht bestätigt")
        for i in range(0,len(data),2048):
            chunk=data[i:i+2048];self.io.write(chunk)
            if self.reply(6)!=str(i+len(chunk)):raise IOError("Block nicht bestätigt")
        if self.reply()!="verified":raise ValueError("Integritätsprüfung fehlgeschlagen")
        result=self.info()
        if (result["version"],result["hash"])!=(status["version"],status["hash"]):raise RuntimeError("Unerwarteter Zustandswechsel")
        print("Update auf Gerät geprüft, unveränderte Firmware und Anzeige.",flush=True)
    def ota_update(self):
        before=self.info()
        if not (before["power"]=="usb" and before["ota"] and before.get("slot") and not before["pending"]):
            raise ValueError("USB-Strom und bestätigte Firmware mit OTA-Zugang erforderlich")
        # Opening the serial adapter can reboot the ESP just before Wi-Fi and NTP start.
        for attempt in range(5):
            if attempt:time.sleep(7)
            self.send("ota-update")
            try:reply=self.reply(210,updating_from=before["version"])
            except TimeoutError:
                if self.info()["version"]==before["version"]:raise
                reply="reboot"
            if reply!="wait":break
        if reply=="current":
            print("Firmware ist aktuell.",before["version"])
            return
        if reply!="reboot":raise RuntimeError("Kein Update installiert. WLAN und Stromversorgung prüfen.")
        # Includes a possible 180 s panel rest before the firmware can confirm its first image.
        until=time.monotonic()+375
        while time.monotonic()<until:
            time.sleep(4)
            now=self.info()
            if now["pending"]:continue
            if int(now["version"])<=int(before["version"]) or before["slot"]==now["slot"]:
                raise RuntimeError("Neue Firmware nicht bestätigt. Rückfall auf die vorherige Version prüfen.")
            print("WLAN-Update bestätigt:",now["version"],now["slot"])
            return
        raise TimeoutError("Start der neuen Firmware nicht bestätigt.")
    def display(self,data,layout='full'):
        if len(data)!=192000 or any((b&15) not in [0,1,2,3,5,6] or (b>>4) not in [0,1,2,3,5,6] for b in data):
            raise ValueError("Ungültiges Vollbild")
        digest=hashlib.sha256(data).hexdigest()
        self.send("image",hash=digest,layout=layout)
        status=self.reply()
        if status=="wait":return False
        if status!="ready":raise ValueError("Display nicht bereit")
        for i in range(0,len(data),1024):
            chunk=data[i:i+1024];self.io.write(chunk)
            if self.reply(6)!=str(i+len(chunk)):raise IOError("Block nicht bestätigt")
        if self.reply(85)!="shown":raise IOError("Bildwechsel nicht bestätigt")
        return True

def token(owner):
    return json.loads((DATA/"access.json").read_text())[owner]["device"]

def relay(dev,owner,once=False):
    headers={"Authorization":"Bearer "+token(owner),"Accept-Encoding":"identity"}
    while True:
        s=dev.info()
        if s["owner"]!=owner:raise RuntimeError("Zuerst diesem Gerät die richtige Rolle zuweisen")
        if s["networks"]:raise RuntimeError("Beim WLAN-Betrieb keine zweite Bildquelle über USB starten.")
        hdr={**headers,"X-Power":"usb","X-Visible":s["hash"],"X-Battery":str(s["battery"]),"X-Wait":str(s["wait"]),"X-Firmware":s["version"]}
        if "widgetWait" in s:hdr["X-Widget-Wait"]=str(s["widgetWait"])
        if s.get("full"):hdr["X-Full"]="1"
        try:
            with request.urlopen(request.Request(BASE+"/api/device",headers=hdr),timeout=25) as res:
                if res.status==200:
                    data=res.read(192001)
                    h=res.headers
                    if h["X-Hash"]!=hashlib.sha256(data).hexdigest():raise ValueError("SHA-256")
                    if s["wait"] and h["X-Hash"]!=s["hash"]:
                        print(owner,"Bildwechsel in",s["wait"],"s",flush=True)
                        if once:
                            time.sleep(s["wait"]+1)
                            continue
                    elif h["X-Hash"]==s["hash"] or dev.display(data,h["X-Layout"]):
                        shown=s if h["X-Hash"]==s["hash"] else dev.info()
                        if shown["hash"]!=h["X-Hash"]:raise ValueError("Bildwechsel nicht bestätigt")
                        body=json.dumps(dict(id=h["X-Card"],hash=h["X-Hash"],proof=h["X-Proof"],wait=shown["wait"])).encode()
                        with request.urlopen(request.Request(BASE+"/api/device",data=body,headers={**headers,"Content-Type":"application/json"}),timeout=15) as ack:
                            if ack.status!=200:raise ValueError("Quittung fehlt")
                            print(owner,"bestätigt",h["X-Card"],flush=True)
        except (HTTPError,URLError,TimeoutError) as e:
            if once:raise
            print(owner,"Verbindung wird erneut versucht",str(e)[:70],flush=True)
        if once:return
        time.sleep(8)

def bridge(port):
    # A USB socket identifies a cable, not the owner. Re-check the chip on every reconnect.
    waiting=False
    while True:
        dev=None
        try:
            dev=Device(port,None)
            info=dev.info()
            if info["networks"]:
                print(port,"WLAN eingerichtet, USB-Brücke bleibt aus.",flush=True)
                return
            owner=ASSIGNED[dev.mac]
            print(port,owner,"verbunden",flush=True)
            waiting=False
            relay(dev,owner)
        # macOS can report a hot unplug directly from tcflush instead of pyserial.
        except (serial.SerialException,termios.error,TimeoutError):
            if not waiting:print(port,"warte auf USB",flush=True)
            waiting=True
        finally:
            if dev:dev.io.close()
        time.sleep(5)

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("mode",choices=["info","configure","relay","bridge","once","image","live","poll","panel-check","ota-check","ota-update"])
    p.add_argument("port");p.add_argument("mac",nargs="?")
    p.add_argument("--owner",choices=list(ASSIGNED.values()));p.add_argument("--file",type=Path)
    a=p.parse_args()
    if a.mode in ("configure","bridge","relay","once") and not ASSIGNED:p.error("Bitte zuerst .private/displays.json einrichten.")
    if a.mode=="bridge":
        if a.mac or a.owner:p.error("bridge erkennt die beiden bekannten Displays automatisch")
        try:bridge(a.port)
        except KeyboardInterrupt:pass
        raise SystemExit()
    if not a.mac or not re.fullmatch(r"[0-9a-f]{12}",a.mac):p.error("MAC mit zwölf Hex-Zeichen fehlt")
    if a.mode=="configure" and not os.environ.get("LOVE_DIR") and (DATA/"online/devices.json").exists():
        DATA=DATA/"online"
    if a.mode in ("configure","relay","once") and not a.owner:p.error("--owner fehlt")
    if a.mode=="image" and not a.file:p.error("--file fehlt")
    dev=Device(a.port,a.mac)
    if a.mode=="configure":dev.configure(a.owner)
    elif a.mode=="panel-check":dev.panel_check()
    elif a.mode=="ota-check":dev.ota_check(a.file or Path(".build/release"))
    elif a.mode=="ota-update":dev.ota_update()
    elif a.mode=="info":print(dev.info())
    elif a.mode=="image":
        status=dev.info()
        if not dev.display(a.file.read_bytes()):raise SystemExit("Ruhezeit: "+str(status["wait"]))
        print("Bild bestätigt")
    elif a.mode in ("relay","once"):
        try:relay(dev,a.owner,a.mode=="once")
        except KeyboardInterrupt:pass
    else:dev.info();dev.send(a.mode);print(dev.reply())
