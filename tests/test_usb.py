import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"tools"))
import usb
from wifi import second_network, main as wifi_main

def serial_port(mac, networks=0):
    port=Mock()
    port.readline.return_value=b"E2L "+json.dumps(dict(mac=mac,networks=networks)).encode()+b"\n"
    return port

@patch.dict(usb.ASSIGNED,{"020000000001":"noah","020000000002":"mia"},clear=True)
class UsbTest(unittest.TestCase):
    def test_panel_check_leaves_capacity_and_verifies_the_current_image(self):
        unit=Mock()
        ok=dict(power='usb',changesLeft=2,hash='test',pending=False,paused=False)
        for key,value in [('power','battery'),('changesLeft',1),('hash',''),('pending',True),('paused',True)]:
            unit.info.return_value={**ok,key:value}
            with self.assertRaises(ValueError):usb.Device.panel_check(unit)
        unit.send.assert_not_called()
        unit.reply.return_value='shown'
        unit.info.side_effect=[ok,ok,ok,dict(ok,hash='updated')]
        usb.Device.panel_check(unit)
        unit.send.assert_called_once_with('panel-check')
        with self.assertRaises(RuntimeError):usb.Device.panel_check(unit)

    @patch("wifi.getpass",return_value="example-password")
    @patch("wifi.second_network")
    @patch("wifi.usb.Device")
    def test_second_wifi_can_accept_or_correct_suggested_name(self,device,save,password):
        units=[Mock(mac=mac) for mac in usb.ASSIGNED]
        for unit in units:
            unit.info.return_value=dict(owner=usb.ASSIGNED[unit.mac],storage=True,power='usb',networks=2)
        with patch.dict("os.environ",LOVE_WIFI_NAME="example"), patch.object(sys.stdin,"isatty",return_value=True), \
                patch.object(sys,'argv',['wifi.py','left','right']), patch.object(usb,"DATA",usb.DATA):
            for typed in ["","changed"]:
                device.side_effect=units
                with patch("builtins.input",return_value=typed):
                    wifi_main()
                save.assert_called_with(Path('.private/online/devices.json'),typed or 'example',"example-password")

    @patch.object(usb.time,"sleep")
    @patch.object(usb.serial,"Serial")
    def test_late_status_does_not_replace_next_ack(self,serial,sleep):
        port=serial_port("020000000001")
        info=port.readline.return_value
        port.readline.side_effect=[info,info,b"E2L ready\n"]
        serial.return_value=port
        dev=usb.Device("test","020000000001")
        self.assertEqual(dev.info()["mac"],dev.mac)
        self.assertEqual(dev.reply(),"ready")
        updated=b"E2L "+json.dumps(dict(mac=dev.mac,version="12")).encode()+b"\n"
        port.readline.side_effect=[info,updated]
        self.assertEqual(dev.reply(updating_from="11"),"reboot")

    @patch.object(usb,"token",return_value="test")
    @patch.object(usb.request,"urlopen")
    def test_ack_uses_panel_wait(self,open_http,token):
        data=bytes([0x11])*192000
        digest=usb.hashlib.sha256(data).hexdigest()
        before=dict(owner="noah",networks=0,hash="",wait=0,battery=90,version="1")
        response=open_http.return_value.__enter__.return_value
        response.status=200
        response.headers={"X-Hash":digest,"X-Layout":"full","X-Card":"white","X-Proof":"proof"}
        response.read.return_value=data
        for pause in (0,179):
            dev=Mock()
            if pause:before["widgetWait"]=pause+180
            dev.info.side_effect=[before,dict(before,hash=digest,wait=pause)]
            usb.relay(dev,"noah",once=True)
            request=open_http.call_args_list[-2].args[0]
            self.assertEqual(request.get_header('X-widget-wait'),str(pause+180) if pause else None)
            self.assertEqual(json.loads(open_http.call_args.args[0].data)["wait"],pause)
            dev.display.assert_called_once_with(data,"full")

    def test_second_wifi_preserves_first_profile_and_credentials(self):
        with TemporaryDirectory() as tmp:
            path=Path(tmp)/'devices.json'
            original={"host":"https://example.org","wifi":[{"ssid":"home","pass":"12345678"}],
                      "noah":{"client":"1","secret":"a"},"mia":{"client":"2","secret":"b"}}
            path.write_text(json.dumps(original))
            for name,password in [('home','12345678'),('two','short'),('ä'*17,'12345678'),('invalid\0','12345678')]:
                with self.assertRaises(ValueError):second_network(path,name,password)
                self.assertEqual(json.loads(path.read_text()),original)
            for name in ['two','other']:
                second_network(path,name,'87654321')
                expected=original['wifi']+[{"ssid":name,"pass":"87654321"}]
                self.assertEqual(json.loads(path.read_text()),dict(original,wifi=expected))
                self.assertEqual(path.stat().st_mode&0o777,0o600)
        unit=Mock(mac='ffffffffffff')
        with self.assertRaises(ValueError):usb.Device.configure(unit,'noah')
        unit.send.assert_not_called()
    @patch.object(usb.time,"sleep")
    def test_ota_waits_for_boot_confirmation(self,sleep):
        unit=Mock()
        old=dict(power="usb",ota=True,version="11",slot="ota_0",pending=False)
        fresh=dict(old,version="12",slot="ota_1")
        unit.reply.side_effect=["wait","reboot","reboot"]
        unit.info.side_effect=[old,dict(fresh,pending=True),fresh]
        usb.Device.ota_update(unit)
        self.assertEqual(unit.send.call_count,2)
        unit.send.assert_called_with("ota-update")
        self.assertEqual(unit.info.call_count,3)
        unit.info.side_effect=[old,old]
        with self.assertRaises(RuntimeError):usb.Device.ota_update(unit)
        unit.reply.side_effect=[TimeoutError()]
        unit.info.side_effect=[old,fresh,fresh]
        usb.Device.ota_update(unit)
        unit.reply.side_effect=[TimeoutError()]
        unit.info.side_effect=[old,old]
        with self.assertRaises(TimeoutError):usb.Device.ota_update(unit)
        unit.send.reset_mock()
        unit.info.side_effect=[dict(old,power="battery")]
        with self.assertRaises(ValueError):usb.Device.ota_update(unit)
        unit.send.assert_not_called()
    @patch.object(usb.time,"sleep")
    @patch.object(usb.serial,"Serial")
    @patch.object(usb,"relay")
    def test_swap_and_unplug(self, relay, serial, sleep):
        noah,mia=serial_port("020000000001"),serial_port("020000000002")
        online=serial_port("020000000001",2)
        serial.side_effect=[noah,usb.serial.SerialException("unplugged"),mia,online]
        relay.side_effect=[usb.termios.error(6,"Device not configured"),usb.serial.SerialException("unplugged")]
        usb.bridge("test")
        self.assertEqual([c.args[1] for c in relay.call_args_list],["noah","mia"])
        for port in (noah,mia,online):
            port.close.assert_called_once()
            self.assertTrue(all(b'"cmd":"info"' in call.args[0] for call in port.write.call_args_list))
    @patch.object(usb.time,"sleep")
    @patch.object(usb.serial,"Serial")
    @patch.object(usb,"relay")
    def test_unknown_chip(self,relay,serial,sleep):
        serial.return_value=serial_port("ffffffffffff")
        with self.assertRaises(ValueError):usb.bridge("test")
        relay.assert_not_called()
    def test_roles_and_networks(self):
        dev=Mock()
        with patch.object(usb,"token",return_value="test"),patch.object(usb.request,"urlopen") as open_http:
            for owner,n in [("mia",0),("noah",1)]:
                dev.info.return_value={"owner":owner,"networks":n}
                with self.assertRaises(RuntimeError):usb.relay(dev,"noah",once=True)
            open_http.assert_not_called()
if __name__=="__main__":unittest.main()
