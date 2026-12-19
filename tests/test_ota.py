import os
import subprocess
import sys
from pathlib import Path
import tempfile
import unittest

class PackageTest(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path=Path(temp.name)
        self.env={**os.environ,"OTA_KEY_DIR":str(self.path/"keys")}
        self.exe=[sys.executable,Path("tools/ota_tool.py").resolve()]
    def invoke(self,*args,ok=True):
        p=subprocess.run(self.exe+list(args),cwd=self.path,env=self.env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
        self.assertEqual(p.returncode==0,ok,p.stdout[:220])
        return p.stdout
    def test_host_change_is_explicit_and_limited_to_https(self):
        header=self.path/"ota_build.h"
        args=("header","--version","42","--out",header)
        self.env.update(LOVE_PREVIOUS_ORIGIN="",LOVE_ORIGIN="https://ink4fun.example.org")
        self.invoke(*args)
        self.assertNotIn("PREVIOUS_APP_ORIGIN",header.read_text())
        for old in ("http://old.example.org","https://old.example.org/path",self.env["LOVE_ORIGIN"]):
            self.env["LOVE_PREVIOUS_ORIGIN"]=old
            self.invoke(*args,ok=False)
        self.env["LOVE_PREVIOUS_ORIGIN"]="https://old.example.org"
        self.invoke(*args)
        self.assertIn('#define PREVIOUS_APP_ORIGIN "https://old.example.org"',header.read_text())
        self.assertIn('#define NEW_APP_ORIGIN "https://ink4fun.example.org"',header.read_text())
        self.assertIn('/ink4fun/"',header.read_text())

    def test_signed_encrypted_release(self):
        self.invoke("header","--version","42","--out",self.path/"ota_build.h")
        app=self.path/"app.bin"
        app.write_bytes(bytes([0xe9])+os.urandom(19660))
        self.invoke("pack","--version","42","--bin",app,"--out-dir",self.path)
        check=("verify","--dir",self.path,"--bin",app)
        self.invoke(*check)
        blob=self.path/"fw-42.enc"
        manifest=self.path/"manifest.bin"
        self.assertNotIn(app.read_bytes()[100:200],blob.read_bytes())
        for f in [blob,manifest]:
            clean=f.read_bytes()
            for mutated in [clean[:-1],bytes([clean[0]^1])+clean[1:],clean[:-1]+bytes([clean[-1]^1])]:
                f.write_bytes(mutated)
                self.invoke(*check,ok=False)
            f.write_bytes(clean)
        app.write_bytes(bytes([0xe9])+os.urandom(19660))
        self.invoke(*check,ok=False)
        self.invoke("rotate")
        self.invoke("verify","--dir",self.path,ok=False)

    def test_publication(self):
        self.invoke("header","--version","42","--out",self.path/"ota_build.h")
        app=self.path/"app.bin"
        app.write_bytes(bytes([0xe9])+os.urandom(343))
        def release(version):
            self.invoke("pack","--version",str(version),"--bin",app,"--out-dir",self.path)
        publish=("publish","--dir",self.path,"--bin",app)
        release(42)
        self.invoke(*publish)
        self.invoke(*publish)
        live=self.path/"releases"
        self.assertEqual({f.name for f in live.iterdir() if not f.name.startswith(".")},{"fw-42.enc","manifest.bin"})
        good=(live/"manifest.bin").read_bytes()
        for version in (42,41):
            release(version)
            self.invoke(*publish,ok=False)
        release(43)
        raw=(self.path/"manifest.bin").read_bytes()
        incomplete=subprocess.run([sys.executable,Path("deploy/receive.py").resolve(),str(len(raw))],
                                  input=raw+b"truncated",cwd=self.path,capture_output=True)
        self.assertNotEqual(incomplete.returncode,0)
        self.assertEqual((live/"manifest.bin").read_bytes(),good)
        self.assertFalse((live/"fw-43.enc").exists())
        self.invoke(*publish)
        self.invoke("verify","--dir",live,"--bin",app)
        self.assertEqual((live/"manifest.bin").read_bytes(),raw)
if __name__=="__main__":unittest.main()
