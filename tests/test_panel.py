"""Exercise the firmware with a simulated BUSY pin and monotonic clock."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import unittest

class PanelTest(unittest.TestCase):
    def test_swiss_nights_alerts_and_reserve(self):
        root=Path(__file__).resolve().parents[1]/'firmware/ink4fun'
        code=r'''
#include <schedule.h>
#include <initializer_list>
#include <cstdlib>
#include <cassert>
int main(){
  setenv("TZ",TZ_CH,1);tzset();
  auto at=[](int month,int day,int hour,int minute=0){
    tm t={};t.tm_year=127;t.tm_mon=month-1;t.tm_mday=day;
    t.tm_hour=hour;t.tm_min=minute;t.tm_isdst=-1;return mktime(&t);
  };
  for(int m:{1,3,10}){
    int d=m==1?5:m==3?28:31;
    const auto morning=at(m,d,5);
    assert(batterySleep(at(m,d-1,23),7200)==(m==1?6:m==3?5:7)*3600);
    assert(nextAwake(at(m,d,0,59))==at(m,d,0,59));
    assert(nextAwake(at(m,d,1))==morning);
    assert(nextAwake(at(m,d,4,59))==morning);
    assert(nextAwake(morning)==morning);
    assert(updatePower(0,50,morning));
    assert(!updatePower(0,100,at(m,d,0,55)));
    assert(updatePower(0,50,at(m,d,0,54)));
    assert(!updatePower(0,100,at(m,d,1)));
    assert(!updatePower(0,100,at(m,d,4,59)));
    assert(updatePower(1,30,at(m,d,1)));
    assert(batterySleep(at(m,d,0,59),60)==morning-at(m,d,0,59));
  }
  assert(batterySleep(0,600)==600);
  const auto noon=at(1,5,12);
  for(int p:{-1,0,10,30,49,101})assert(!updatePower(0,p,noon));
  assert(!updatePower(-1,100,noon)&&!updatePower(0,90,0));
  assert(updatePower(0,50,noon)&&updatePower(0,100,noon));
  assert(!updatePower(1,29,noon)&&updatePower(1,-1,noon));
  assert(!updateDue(noon,0,300)&&!updateDue(noon,noon-86399,1800));
  assert(updateDue(noon,noon-86400,301)&&updateDue(noon,0,1800));
  assert(!updateDue(0,0,1800));
  int64_t outage=0;
  assert(graceRemaining(outage,100)==1800);
  assert(graceRemaining(outage,101)==1799);
  assert(graceRemaining(outage,700)==1200);
  assert(graceRemaining(outage,1900)==0);
  assert(graceRemaining(outage,1797595222)==1800);
  assert(graceRemaining(outage,1797595221)==1800);
  assert(!inReserve(false,11,false)&&inReserve(false,10,false));
  assert(inReserve(false,0,false)&&inReserve(false,15,true)&&!inReserve(false,16,true));
  assert(!inReserve(false,-1,false)&&inReserve(false,-1,true)&&!inReserve(true,5,true));
}
'''
        with TemporaryDirectory() as tmp:
            exe=Path(tmp)/"schedule"
            run(["c++","-std=c++17","-I",str(root),"-x","c++","-","-o",str(exe)],input=code,text=True,check=True)
            run([exe],check=True)

    def test_changes_and_busy(self):
        source=(Path(__file__).resolve().parents[1]/'firmware/ink4fun/panel.h').read_text()
        timing=source[source.index('constexpr size_t FRAME'):source.index('static String sha')]
        draw=source[source.index('static bool drivePanel'):source.index('static String framePath')]
        code=r'''
#include <cstdint>
#include <cstdio>
#include <cassert>
#define RTC_DATA_ATTR
constexpr int LOW=0,HIGH=1,MSBFIRST=1,SPI_MODE0=0,INPUT=0,INPUT_PULLUP=1,OUTPUT=2;
uint32_t now=0,startMs=0,driverMs=26000,busyOn=1,busyOff=26000;
unsigned inits=0,refreshes=0,missPower=0,missRefresh=0,glitch=0;
bool active=false;
uint32_t millis(){return now;}
void delay(uint32_t t){now+=t;}
int digitalRead(int){return active&&now-startMs>=busyOn&&now-startMs<busyOff?LOW:HIGH;}
int levels[17]{},modes[17]{};
void digitalWrite(int pin,int level){levels[pin]=level;}
void pinMode(int pin,int mode){modes[pin]=mode;}
int SPISettings(int hz,int,int){assert(hz==1000000);return 1;}
struct Preferences{
  bool uncertain=false;
  uint16_t debt=0;
  int saved=-1;
  bool isKey(const char*){return true;}
  bool getBool(const char*,bool){return uncertain;}
  uint8_t getUChar(const char*,uint8_t fallback){return saved<0?fallback:saved;}
  uint16_t getUShort(const char*,uint16_t){return debt;}
  bool putUShort(const char*,uint16_t v){debt=v;return true;}
} prefs;
struct Driver{
  void (*busy)(const void*)=nullptr;
  uint32_t resetAt=0;
  void setBusyCallback(void (*cb)(const void*)){busy=cb;}
  void init(int,bool initial,int reset,bool){assert(!initial&&reset==20);resetAt=now;active=false;++inits;}
  template<class... T>void begin(T...){}
  template<class... T>void selectSPI(T...){}
  template<class... T>void writeNative(T...){
    assert(now-resetAt>=50 && modes[13]==INPUT_PULLUP);
    assert(levels[16]&&levels[14]&&modes[14]==OUTPUT&&modes[15]==INPUT_PULLUP);
    if(missPower) --missPower; else busy(nullptr);
  }
  void refresh(bool){
    ++refreshes;startMs=now;
    if(glitch){--glitch;busy(nullptr);delay(6);active=busyOn>6;return;}
    if(missRefresh){--missRefresh;delay(7);return;}
    active=true;
    if(driverMs>busyOn&&busyOff>busyOn)busy(nullptr);
    now=startMs+driverMs;
  }
  void end(){}
  void hibernate(){assert(digitalRead(13)==HIGH);busy(nullptr);}
  template<class... T>void printf(const char*,T...){}
  void println(const char*){}
} hspi,screen,Serial;
''' +timing+draw+r'''
int main(){
  auto left=[](){return changesLeft(ageSeconds());};
  // Independent reference model: each idle second earns one credit, and a
  // waveform costs 180. Exhaust the entire state space at one-second resolution.
  constexpr unsigned capacity=BURST*REST;
  for(int interrupted=0;interrupted<=1;interrupted++){
    recovering=interrupted;
    for(unsigned spent=0;spent<=capacity;spent++){
      restDebt=spent;
      unsigned credits=capacity-spent;
      for(unsigned age=0;age<=capacity+1;age++){
        secondsAtBoot=age;
        const unsigned lock=interrupted&&age<REST ? REST-age : 0;
        assert(left()==(lock?0:credits/REST));
        for(unsigned slots=1;slots<=BURST;slots++){
          unsigned missing=credits>=slots*REST ? 0 : slots*REST-credits;
          assert(waitSeconds(slots)==(missing>lock?missing:lock));
        }
        if(credits<capacity)++credits;
      }
    }
  }
  secondsAtBoot=0;restDebt=0;recovering=false;
  auto draw=[](){
    bool ok=drawFrame(nullptr);
    if(ok){prefs.saved=occupied(restDebt);recovering=false;}
    assert(!levels[16]&&modes[14]==INPUT);
    return ok;
  };
  assert(left()==3 && draw() && left()==2 && waitSeconds()==0);
  restDebt=0;restoreChanges();
  assert(left()==2 && draw() && left()==1 && waitSeconds()==0);
  assert(waitSeconds(2)==180);
  assert(draw() && left()==0 && waitSeconds()==180 && waitSeconds(2)==360);
  uint32_t t=now;
  assert(!draw() && now==t);
  delay(179999); assert(!draw() && waitSeconds()==1);
  delay(1); assert(waitSeconds()==0 && left()==1 && draw() && waitSeconds()==180);
  delay(180000); assert(left()==1);
  delay(180000); assert(left()==2);
  delay(180000); assert(left()==3);
  // Two partial rest periods add up. Driver time and idle time at capacity do not.
  assert(draw());delay(90000);assert(draw() && waitSeconds(2)==90);
  restDebt=0;restoreChanges();assert(waitSeconds(2)==90);
  delay(60000);assert(draw() && !left() && waitSeconds()==30);
  delay(29999);assert(!draw() && waitSeconds()==1);
  delay(1);assert(left()==1 && waitSeconds(2)==180);
  delay(360000);assert(left()==3);
  driverMs=7;busyOn=19;busyOff=26240;
  assert(draw() && left()==2);
  delay(1800000);busyOn=700;
  unsigned n=refreshes;
  assert(draw() && left()==2 && refreshes==n+1);
  delay(180000);missPower=1;
  unsigned i=inits;n=refreshes;
  assert(draw() && inits==i+2 && refreshes==n+1 && left()==2);
  delay(1800000);missRefresh=1;n=refreshes;
  assert(draw() && refreshes==n+2 && left()==2 && waitSeconds()==0);
  delay(1800000);glitch=1;busyOn=40;n=refreshes;
  assert(draw() && refreshes==n+1 && left()==2);
  delay(1800000);glitch=1;busyOn=1;n=refreshes;
  assert(draw() && refreshes==n+2 && left()==2);
  delay(1800000);glitch=2;n=refreshes;
  assert(!draw() && refreshes==n+2 && waitSeconds()==180);
  delay(1800000);busyOff=0;n=refreshes;
  assert(!draw() && refreshes==n+2 && waitSeconds()==180);
  delay(179999);assert(!draw() && waitSeconds()==1);
  delay(1);busyOn=1;busyOff=26000;assert(left()==3 && draw() && left()==2);
  delay(540000);busyOff=90000;n=refreshes;
  assert(!draw() && refreshes==n+1 && waitSeconds()==180);
  delay(540000);driverMs=200;busyOff=190;n=refreshes;
  assert(!draw() && refreshes==n+1 && waitSeconds()==180);
  delay(540000);driverMs=7;missPower=2;busyOff=0;n=refreshes;
  assert(!draw() && refreshes==n && waitSeconds()==180);
  prefs.debt=0;prefs.saved=1;prefs.uncertain=true;restoreChanges();assert(left()==0);
  delay(180000);assert(left()==2);
  secondsAtBoot=0;referenceMs=now;
  prefs.debt=65535;restoreChanges();assert(left()==0 && waitSeconds(2)==360);
  prefs={};restoreChanges();assert(left()==2);
  now=UINT32_MAX-20;busyOff=25980;
  assert(draw() && left()==2);
  delay(CARE*1000-1);assert(ageSeconds()<CARE && left()==3);
  delay(1);assert(ageSeconds()==CARE);
}
'''
        with TemporaryDirectory() as tmp:
            exe=Path(tmp)/"panel"
            run(["c++","-std=c++17","-x","c++","-","-o",str(exe)],input=code,text=True,check=True)
            run([exe],check=True)
