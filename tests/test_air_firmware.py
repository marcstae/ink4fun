"""Exercise the actual overlay, panel persistence, HTTP and button paths on the host."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import unittest


class OverlayTest(unittest.TestCase):
    def test_temporary_frame(self):
        root = Path(__file__).resolve().parents[1] / "firmware/ink4fun"
        ino = (root / "ink4fun.ino").read_text()
        panel = (root / "panel.h").read_text()
        notice = (root / "notice.h").read_text()
        power = (root / "power.h").read_text()

        def part(source, start, end):
            return source[source.index(start):source.index(end, source.index(start))]

        code = r'''
#include <algorithm>
#include <cassert>
#include <cstdlib>
#include <map>
#include <random>
#include <string>
#include <vector>
#include <schedule.h>
#include <air.h>
using std::min, std::max;
#define RTC_DATA_ATTR
struct String:std::string {
 using std::string::string;
 String(int n):std::string(std::to_string(n)){}
 String(unsigned n):std::string(std::to_string(n)){}
 long toInt()const{return atol(c_str());}
 bool isEmpty()const{return empty();}
};
uint32_t ms=100,nap=1800,nextPoll=0,manualUntil=0,serialUntil=0,planned=0;
int64_t epoch=1800000000,sleptAt=0,lastOta=0;
#define time(x) (epoch+ms/1000)
uint32_t millis(){return ms;}
bool before(uint32_t deadline){return deadline&&int32_t(deadline-ms)>0;}
long constrain(long n,long a,long b){return min(max(n,a),b);}
bool storageReady=true,paused=false,userWake=false,maskInfos=false,contact=false,updating=false;
int percent=20,powerSource=0,failures=0,draws=0,stores=0,updates=0,reads=0,reports=0;
bool otaPendingVerify(){return updating;}
void otaConfirm(){updating=false;}
void runUpdate(bool){++updates;}
const char* powerMode(){return "battery";}
struct PowerCut{};
int untilCut=-1;
bool checkpoint(){
 if(untilCut>0&&!--untilCut)throw PowerCut{};
 return true;
}
struct Preferences {
 std::map<String,uint64_t> n;
 std::map<String,String> s;
 bool isKey(String k){return s.count(k)||n.count(k);}
 unsigned getUChar(String k,unsigned d){return n.count(k)?n[k]:d;}
 unsigned getUShort(String k,unsigned d){return n.count(k)?n[k]:d;}
 bool getBool(String k,bool d){return n.count(k)?bool(n[k]):d;}
 uint64_t getULong64(String k,uint64_t d){return n.count(k)?n[k]:d;}
 String getString(String k,String d){return s.count(k)?s[k]:d;}
 bool putBool(String k,bool v){n[k]=v;return checkpoint();}
 bool putUChar(String k,unsigned v){n[k]=v;return checkpoint();}
 bool putUShort(String k,unsigned v){n[k]=v;return checkpoint();}
 bool putULong64(String k,uint64_t v){n[k]=v;return checkpoint();}
 bool putString(String k,String v){s[k]=v;return checkpoint();}
} prefs;
''' + part(notice, 'enum class Notice', '// Compose') + part(panel, 'constexpr size_t FRAME', 'static String sha') + r'''
struct Buf {
 std::vector<uint8_t> bytes;
 uint8_t* data;
 bool failed=false;
 Buf(size_t size):bytes(size),data(bytes.data()){}
};
struct File {
 char* value;
 explicit operator bool(){return true;}
 size_t size(){return FRAME;}
 size_t write(const uint8_t* data,size_t n){*value=*data;++stores;return n;}
 size_t read(uint8_t* data,size_t n){++reads;memset(data,*value,n);return n;}
 void close(){}
};
struct {
 std::map<String,char> slots;
 File open(String k,const char*){return {&slots[k]};}
} LittleFS;
String sha(const uint8_t* data,size_t){return String(64,*data);}
bool frameOK(const uint8_t* data,const String& hash){return sha(data,FRAME)==hash;}
bool busyError=false;
char panel=0;
bool drivePanel(const uint8_t* data){
 assert(prefs.n["uncertain"]&&prefs.n["restDebt"]==debtAfter(ageSeconds())+REST);
 checkpoint();
 ms+=25000;
 ++draws;panel=*data;checkpoint();return !busyError;
}
struct NoticePage {
 uint8_t* pixels;
 NoticePage(uint8_t* p):pixels(p){}
 void card(uint8_t*,String){}
 void charge(){*pixels='k';}
 void banner(Notice){*pixels='d';}
};
''' + panel[panel.index('static bool drawFrame'):] + r'''
constexpr int LOW=0,HIGH=1,WIFI_OFF=0,ESP_EXT1_WAKEUP_ANY_LOW=1;
using gpio_num_t=int;
struct {template<class... T>void printf(T...){}void flush(){}} Serial;
struct {bool off=false;void mode(int v){off=v==WIFI_OFF;}} WiFi;
void digitalWrite(int,int){}
void gpio_hold_en(int){}
void rtc_gpio_pullup_en(int){}
void rtc_gpio_pulldown_dis(int){}
uint64_t wakeMask=0;
void esp_sleep_enable_ext1_wakeup(uint64_t keys,int){wakeMask=keys;}
void esp_sleep_enable_timer_wakeup(uint64_t us){planned=us/1000000;}
void esp_deep_sleep_start(){}
''' + power[power.index('RTC_DATA_ATTR static uint64_t stuckKeys'):] + part(ino, 'static void restoreAge()', 'static bool connectProfile') + r'''
void wake(uint32_t seconds){epoch=time(nullptr)+seconds;ms=0;referenceMs=0;restoreAge();}
constexpr unsigned FW_VERSION=1;
const String original="123456789abcdef",other="111111111111111";
struct Reply {
 int status=200;
 String layout="air",card=original,hash=String(64,'b'),proof=String(64,'f'),gift="0";
 int received=FRAME;
 uint32_t delay=0;
} response;
std::map<String,String> request;
struct HTTPClient {
 void collectHeaders(const char**,int){}
 void addHeader(String k,String v){request[k]=v;}
 int GET(){ms+=response.delay;return response.status;}
 String header(String k){
   if(k=="X-Card")return response.card;
   if(k=="X-Layout")return response.layout;
   if(k=="X-Hash")return response.hash;
   if(k=="X-Gift")return response.gift;
   if(k=="X-Proof")return response.proof;
   return "1800";
 }
 int writeToStream(Buf* b){*b->data=response.hash[0];return response.received;}
 void end(){}
};
struct NetworkClientSecure{};
bool startRequest(NetworkClientSecure&,HTTPClient&){request.clear();return true;}
struct {void addHeaders(HTTPClient&){}void sent(){}} climate;
std::vector<String> acks;
int airAck=200,ordinaryAck=200;
int confirm(const String& id,const String& hash,const String& proof){
 assert(hash==response.hash&&proof==response.proof);
 acks.push_back(id);
 int status=id=="air"?airAck:ordinaryAck;
 if(status==409){response={200,"full",other,String(64,'c')};ordinaryAck=200;}
 return status;
}
int held=-1;
int digitalRead(int pin){return pin==held?LOW:HIGH;}
bool fetchPost(bool low){
 assert(low&&WiFi.off&&currentNotice()==Notice::Charge&&panel=='k');
 ++reports;return false;
}
''' + part(ino, 'static bool canOfferAir(', 'static bool fetchPost(') + part(ino, 'static bool reservePower()', 'static void protect(') + r'''
bool fetch(bool low=false){int status=0;return poll(status,low);}
void clean(){
 air={};response={};ordinaryAck=airAck=200;acks.clear();busyError=false;
 prefs={};prefs.s["hash"]=String(64,'a');prefs.s["layout"]="right";
 LittleFS.slots["/a.frame"]='a';panel='a';draws=stores=updates=0;
 userWake=maskInfos=recovering=false;restDebt=0;secondsAtBoot=0;referenceMs=0;ms=100;sleptAt=0;
 epoch=1800000000;percent=20;powerSource=0;
 paused=updating=WiFi.off=false;storageReady=true;reads=reports=0;
 stuckKeys=wakeKeys=wakeMask=0;manualUntil=serialUntil=planned=0;
 held=-1;for(auto& t:pressedAt)t=0;
}
void start(){
 assert(fetch()&&request["X-Air"]=="ready"&&request["X-Visible"]==String(64,'a'));
 assert(currentNotice()==Notice::Air&&panel=='b'&&draws==1&&stores==0&&updates==0);
 assert(acks.size()==1&&acks[0]=="air"&&air.remaining(ageSeconds())==900);
 assert(prefs.s["hash"]==String(64,'a')&&prefs.s["layout"]=="right"&&visibleHash().empty());
}
int main(){
 setenv("TZ",TZ_CH,1);tzset();clean();
 auto ready=[](){return canOfferAir(visibleHash());};
 assert(ready());
 assert(!AirOverlay::validCard(nullptr)&&!AirOverlay::validHash(nullptr));
 for(bool* blocked:{&userWake,&maskInfos,&updating}){*blocked=true;assert(!ready());*blocked=false;}
 for(auto warning:{Notice::Wifi,Notice::Service,Notice::Charge,Notice::Air}){
  prefs.n["notice"]=uint8_t(warning);assert(!ready());
 }
 prefs.n.clear();prefs.n["uncertain"]=1;assert(!ready());prefs.n.clear();
 restDebt=REST;assert(!ready());ms+=180000;assert(ready());
 percent=19;assert(!ready());powerSource=1;assert(ready());
 response.status=204;assert(fetch(true)&&!request.count("X-Air"));
 clean();start();response.status=204;
 sleepNow(7200);assert(planned==900);wake(850);
 assert(fetch()&&request["X-Air"]==original&&request["X-Visible"]==String(64,'b'));
 assert(draws==1&&acks.size()==1&&updates==0);
 sleepNow(3000);assert(planned==50);wake(50);
 response={200,"right",original,String(64,'a')};
 assert(fetch()&&!request.count("X-Air")&&request["X-Visible"].empty());
 assert(panel=='a'&&draws==2&&stores==0&&acks.back()==original&&!ready());
 ms+=10799000;assert(!ready());ms+=1000;assert(ready());

 // Short right press already released at boot, or held through the first loop.
 for(int button:{KEY_R,KEY_M}){
  clean();start();wakeKeys=1ULL<<button;held=button==KEY_M?button:-1;
  buttons();held=-1;buttons();buttons();
  assert(!air.remaining(ageSeconds())&&userWake&&maskInfos==(button==KEY_M));
  restoreExpiredAir();assert(panel=='a'&&draws==2&&stores==0&&currentNotice()==Notice::None);
  assert(prefs.s["layout"]=="right"&&acks.size()==1);
 }
 clean();start();held=KEY_R;buttons();ms+=60;held=-1;buttons();
 response={200,"full",other,String(64,'c')};assert(fetch());restoreExpiredAir();
 assert(!request.count("X-Air")&&request["X-Visible"].empty()&&panel=='c'&&draws==2&&acks.back()==other);
 clean();start();response={200,"full",other,String(64,'c')};assert(fetch());
 assert(request["X-Air"]==original&&panel=='c'&&draws==2&&stores==1&&acks.back()==other);
 clean();airAck=409;assert(fetch()&&acks.size()==2&&acks[0]=="air"&&acks[1]==other);
 assert(panel=='c'&&draws==2&&!request.count("X-Air")&&request["X-Visible"].empty());
 clean();airAck=503;assert(!fetch()&&panel=='b'&&acks.size()==1);
 response={200,"right",original,String(64,'a')};
 assert(fetch()&&request["X-Air"]==original&&panel=='a'&&draws==2&&stores==0);
 clean();response.card="white";start();response.status=204;assert(fetch()&&request["X-Air"]=="white");
 clean();start();ms+=895000;response.status=204;response.delay=10000;
 assert(fetch());restoreExpiredAir();assert(panel=='a'&&draws==2&&stores==0);
 clean();start();air={};epoch=0;restoreExpiredAir();
 assert(panel=='a'&&prefs.n["airEnd"]==1);epoch=1800000000;ms+=600000;
 assert(!ready()&&prefs.n["airEnd"]>1700000000);
 clean();start();assert(showNotice(Notice::Charge));
 assert(panel=='k'&&!air.card[0]&&stores==0&&currentNotice()==Notice::Charge);
 clean();start();LittleFS.slots["/a.frame"]='x';ms+=CARE*1000;
 restoreExpiredAir();maintainPanel();
 assert(panel=='b'&&draws==1&&prefs.n["uncertain"]&&visibleHash().empty());
 response={200,"right",original,String(64,'a')};
 assert(fetch()&&request["X-Visible"].empty()&&panel=='a'&&stores==1);
 assert(refreshStored()&&panel=='a'&&stores==1);

 // The reserve screen needs no network, clean slot, or working filesystem.
 for(int level=0;level<=10;++level){
  clean();percent=level;serialUntil=30000;storageReady=false;
  assert(reservePower()&&planned==14400&&reads==0&&stores==0&&acks.empty());
  assert(draws==(level>0)&&reports==(level>=6));
  if(!level){assert(panel=='a');continue;}
  assert(panel=='k'&&visibleHash().empty()&&prefs.s["hash"]==String(64,'a'));
  wake(14400);percent=15;assert(reservePower()&&draws==1);
  wake(14400);percent=-1;assert(reservePower()&&draws==1);
  wake(14400);percent=0;assert(reservePower()&&draws==1);
  powerSource=1;storageReady=true;
  assert(!reservePower()&&refreshStored()&&panel=='a'&&stores==0&&draws==2);
 }
 clean();percent=11;assert(!reservePower());percent=-1;assert(!reservePower());
 percent=9;updating=true;assert(!reservePower());updating=false;
 assert(reservePower()&&draws==1);percent=16;assert(!reservePower());
 response={200,"full",other,String(64,'c')};
 assert(fetch()&&panel=='c'&&acks.size()==1&&acks[0]==other);

 // A depleted frame still waits for panel rest. Night blocks radio use, not the notice.
 clean();percent=7;restDebt=BURST*REST;epoch=1798156740; // 00:59 in Zurich
 assert(!quietRemaining()&&reservePower()&&planned==180&&draws==0);
 wake(180);assert(quietRemaining()&&reservePower()&&draws==1&&reports==0&&panel=='k');
 clean();percent=9;busyError=true;assert(reservePower()&&draws==1&&reports==0);
 busyError=false;wake(planned);assert(reservePower()&&draws==2&&panel=='k'&&reports==1);

 // Continuous pressure in a parcel cannot erase a card or cause an immediate wake loop.
 for(int button:{KEY_R,KEY_M,KEY_L}){
  clean();held=button;wakeKeys=1ULL<<button;buttons();
  ms+=5001;buttons();assert(!paused&&draws==0);
  ms+=4999;buttons();buttons();sleepNow(1800);
  assert(stuckKeys==(1ULL<<button)&&!(wakeMask&stuckKeys)&&wakeMask&&planned==1800);
  wake(1800);buttons();held=-1;buttons();
  assert(!stuckKeys&&!userWake&&!paused&&!maskInfos&&!manualUntil&&draws==0);
  held=button;buttons();ms+=50;held=-1;buttons();assert(userWake);
 }
 clean();held=KEY_R;buttons();ms+=5000;held=-1;buttons();
 assert(paused&&panel==0x11&&draws==1);
 clean();percent=10;held=KEY_R;buttons();ms+=5000;held=-1;buttons();
 assert(!paused&&reservePower()&&draws==1&&panel=='k');
 clean();start();response.status=204;response.hash=String(64,'d');
 assert(!fetch());restoreExpiredAir();assert(panel=='a'&&draws==2&&acks.size()==1);
 clean();start();assert(!fetch());assert(acks.size()==1&&draws==1);
 for(int fault=0;fault<9;fault++){
  clean();
  switch(fault){
    case 0:response.gift="1";break;
    case 1:response.card="welcome";break;
    case 2:response.card="123456789abcde!";break;
    case 3:response.hash=String(64,'z');break;
    case 4:response.proof=String(64,'z');break;
    case 5:response.status=204;break;
    case 6:response.received=FRAME-1;break;
    case 7:LittleFS.slots["/a.frame"]='x';break;
    case 8:response.layout="unknown";break;
  }
  assert(!fetch()&&acks.empty()&&draws==0&&stores==0);
 }
 clean();busyError=true;assert(!fetch()&&acks.empty()&&waitSeconds()==180);
 restoreExpiredAir();assert(draws==1);ms+=180000;busyError=false;restoreExpiredAir();
 assert(draws==2&&panel=='a'&&stores==0);

 // A reset while writing does not forget the charge or consume one on every boot.
 clean();response={200,"full","welcome",String(64,'b')};
 restDebt=REST;ms+=60000;busyError=true;
 assert(!fetch()&&draws==1&&acks.empty()&&prefs.n["restDebt"]==300);
 busyError=false;secondsAtBoot=CARE;wake(0);
 assert(waitSeconds()==180&&waitSeconds(2)==180&&visibleHash().empty());
 assert(fetch()&&draws==1&&nap==180&&request["X-Widget-Wait"]=="180");
 sleepNow(179);wake(179);assert(waitSeconds()==1&&fetch()&&draws==1);
 ms+=1000;assert(changesLeft(ageSeconds())==2&&waitSeconds(2)==0);
 // The reply arrives while the welcome image is being restored.
 ordinaryAck=409;assert(fetch()&&acks.size()==2&&acks[0]=="welcome"&&acks[1]==other);
 assert(draws==3&&panel=='c'&&!recovering&&waitSeconds()==120&&waitSeconds(2)==300);
 sleepNow(120);wake(120);
 assert(waitSeconds()==0&&waitSeconds(2)==180&&changesLeft(ageSeconds())==1);
 response.status=204;assert(fetch()&&draws==3&&request["X-Widget-Wait"]=="180");
 sleepNow(180);wake(180);assert(fetch()&&request["X-Widget-Wait"]=="0");
 // With the last slot used by the outdated frame, the replacement must wait.
 clean();restDebt=2*REST;response={200,"full",original,String(64,'b')};ordinaryAck=409;
 assert(fetch()&&draws==1&&acks.size()==1&&nap==180);
 ms+=180000;assert(fetch()&&draws==2&&acks.back()==other);

 // Cut power after every NVS write, at the start of BUSY and at its end.
 // A completed commit is visible. Any earlier cut must wait, even after
 // multiple boots. Sleeping during that wait must count as rest.
 int cuts=0;
 for(int step=1;step<=20;++step){
  clean();prefs.n["changes"]=1;prefs.n["restDebt"]=REST;restDebt=REST;ms+=60000;
  response={200,"right",original,String(64,'b')};
  untilCut=step;
  try{assert(fetch());untilCut=-1;break;}
  catch(const PowerCut&){++cuts;}
  assert(acks.empty());
  const bool complete=!prefs.n["uncertain"];
  const auto saved=prefs.n["restDebt"];
  assert(saved==(step==1?180:300));
  restDebt=secondsAtBoot=0;recovering=false;wake(0);
  if(complete){
   assert(visibleHash()==response.hash&&changesLeft(0)==1&&waitSeconds(2)==120);
   assert(fetch()&&draws==1&&acks.size()==1);
  }else{
   assert(visibleHash().empty()&&waitSeconds()==180);
   ms+=119000;assert(waitSeconds()==61);
   wake(0);assert(waitSeconds()==180&&prefs.n["restDebt"]==saved);
   sleepNow(179);wake(179);assert(waitSeconds()==1&&fetch()&&acks.empty());
   ms+=1000;assert(!waitSeconds()&&changesLeft(ageSeconds())==(saved==180?3:2));
   assert(fetch()&&acks.size()==1&&visibleHash()==response.hash);
   assert(restDebt==saved&&!recovering);
  }
 }
 assert(cuts==10);

 // Reproducible sequences of ordinary draws, duplicate images, BUSY failures
 // and deep sleep. The reference gains credits only for elapsed idle seconds.
 std::mt19937 random(20261224);
 for(int series=0;series<100;series++){
  clean();prefs.n["changes"]=0;
  unsigned credits=540,guard=0;
  for(int action=0;action<1000;action++){
   const unsigned dt=random()%4==0?random()%541:random()%100;
   if(dt&&random()%3==0){sleepNow(dt);wake(dt);}
   else ms+=dt*1000;
   credits=min(540U,credits+dt);guard=guard>dt?guard-dt:0;
   const bool duplicate=!recovering&&random()%7==0;
   uint8_t pixel=duplicate?panel:panel=='a'?'b':'a';
   busyError=random()%11==0;
   const int before=draws;
   const bool done=displayImage(&pixel,String(64,pixel),"full");
   if(duplicate)assert(done&&draws==before);
   else if(credits<180||guard)assert(!done&&draws==before);
   else{
    assert(draws==before+1&&done!=busyError);
    credits-=180;
    if(busyError)guard=180;
   }
   assert(changesLeft(ageSeconds())==(guard?0:credits/180));
   assert(waitSeconds()==max(guard,credits<180?180-credits:0U));
   assert(waitSeconds(2)==max(guard,credits<360?360-credits:0U));
  }
 }
}
'''
        with TemporaryDirectory() as tmp:
            exe = Path(tmp) / 'air'
            run(['c++', '-std=c++17', '-I', str(root), '-x', 'c++', '-', '-o', str(exe)],
                input=code, text=True, check=True)
            run([exe], check=True)
