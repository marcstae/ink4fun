"""Run the E1002 SHT40 driver with a simulated I²C bus and HTTP request."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import unittest


class ClimateFirmwareTest(unittest.TestCase):
    def test_measurement_and_delivery(self):
        root = Path(__file__).resolve().parents[1] / "firmware/ink4fun"
        code = r'''
#include <array>
#include <cassert>
#include <cstdint>
#include <cstdio>
#include <map>
#include <string>

uint32_t now=0;
uint32_t millis(){return now;}
void delay(uint32_t ms){now+=ms;}
using Frame=std::array<uint8_t,6>;
const Frame room={0x61,0x22,0xc4,0x64,0xc3,0x43};
enum Fault {none, init, writeFail, nack, shortRead, emptyRead, transient};
struct {
  Frame data=room;
  Fault fault=none;
  bool active=false,writing=false;
  int attempts=0,pos=0;
  uint32_t started=0;
  bool begin(int sda,int scl,int hz){
    assert(!active&&sda==19&&scl==20&&hz==100000);
    return active=(fault!=init);
  }
  void setTimeOut(int ms){assert(ms==20);}
  void beginTransmission(int address){assert(active&&!writing&&address==0x44);writing=true;}
  int write(int cmd){assert(writing&&cmd==0xfd);return fault==writeFail?0:1;}
  int endTransmission(){
    assert(writing);writing=false;started=now;++attempts;
    return fault==nack||(fault==transient&&attempts==1)?2:0;
  }
  size_t requestFrom(int address,size_t size){
    assert(active&&!writing&&address==0x44&&size==6&&now-started>=10);
    pos=0;return fault==shortRead?5:6;
  }
  int read(){return fault==emptyRead&&pos==3?-1:data.at(pos++);}
  void end(){assert(active&&!writing);active=false;}
} Wire1;

std::string String(uint32_t age){return std::to_string(age);}
std::string String(float v,int precision){
  char buf[16];assert(precision==1);snprintf(buf,sizeof buf,"%.1f",v);return buf;
}
struct HTTPClient {
  std::map<std::string,std::string> values;
  void addHeader(std::string name,std::string value){values.emplace(name,value);}
};
#include <climate.h>

void expect(const RoomClimate& climate,const char* t=nullptr,const char* h=nullptr,int age=0){
  assert(!Wire1.active);
  HTTPClient http;climate.addHeaders(http);
  if(!t){assert(http.values.empty());return;}
  assert(http.values.size()==3&&http.values.at("X-Temperature")==t&&http.values.at("X-Humidity")==h);
  assert(http.values.at("X-Climate-Age")==std::to_string(age));
}
int main(){
  RoomClimate live;expect(live);
  live.sample();expect(live,"21.4","43.2");
  now=30000;live.sample();expect(live,"21.4","43.2",30); // Wi-Fi retry
  live.sent();expect(live);
  now=299999;live.sample();expect(live);assert(Wire1.attempts==1);
  now=300000;live.sample();expect(live,"21.4","43.2");
  now=600000;expect(live); // undelivered sample expired
  Wire1.fault=nack;live.sample();expect(live);
  now+=10000;live.sample();expect(live);assert(Wire1.attempts==4);
  Wire1.fault=none;now=900000;live.sample();expect(live,"21.4","43.2");
  for(auto fault:{init,writeFail,nack,shortRead,emptyRead,transient}){
    Wire1={};Wire1.fault=fault;
    RoomClimate wake;wake.sample();
    if(fault==transient){expect(wake,"21.4","43.2");assert(Wire1.attempts==2);}
    else expect(wake);
  }
  Wire1={};
  for(int bit=0;bit<48;bit++){
    Wire1.data=room;Wire1.data[bit/8]^=1<<(bit%8);
    RoomClimate wake;wake.sample();expect(wake);
  }
  auto verify=[](Frame data,const char* t=nullptr,const char* h=nullptr){
    Wire1.data=data;RoomClimate wake;wake.sample();expect(wake,t,h);
  };
  verify({0x3d,0xe1,0x83,0x00,0x00,0x81},"-2.7","0.0");
  verify({0x07,0x50,0x51,0xff,0xff,0xac},"-40.0","100.0");
  verify({0x99,0x99,0xbe,0x0c,0x4a,0xd3},"60.0","0.0");
  verify({0x41,0xd4,0x3c,0x7c,0xed,0x83},"0.0","55.0");
  verify({0x61,0x22,0xc4,0xbe,0xef,0x92},"21.4","87.2"); // Sensirion CRC example
  verify({0x99,0xbe,0xaf,0x20,0xc4,0xde}); // 60.1 °C, good CRC
  verify({0x07,0x2b,0x43,0x3f,0x7d,0x1e}); // −40.1 °C, good CRC
  Wire1={};now=UINT32_MAX-5;
  RoomClimate wrap;wrap.sample();expect(wrap,"21.4","43.2");
  wrap.sent();now+=299989;wrap.sample();expect(wrap);
  now++;wrap.sample();expect(wrap,"21.4","43.2");
}
'''
        with TemporaryDirectory() as tmp:
            for name in ("Wire.h", "HTTPClient.h"):
                (Path(tmp) / name).touch()
            exe = Path(tmp) / "climate"
            run(["c++", "-std=c++17", "-Wall", "-Wextra", "-Werror", "-I", tmp, "-I", str(root),
                 "-x", "c++", "-", "-o", str(exe)], input=code, text=True, check=True)
            run([exe], check=True)
