#pragma once
#include <Arduino.h>
#include <psa/crypto.h>
#include <GxEPD2_EPD.h>
#include <epd7c/GxEPD2_730c_GDEP073E01.h>
#include <LittleFS.h>
#include <Preferences.h>
#include "notice.h"
#include "air.h"

constexpr size_t FRAME=800*480/2;
constexpr uint32_t REST=180, CARE=23*3600;
constexpr uint8_t BURST=3;
constexpr int BUSY_PIN=13, KEY_R=3, KEY_M=4, KEY_L=5, LED_PIN=6;
extern Preferences prefs;
extern bool storageReady;
RTC_DATA_ATTR uint32_t secondsAtBoot=0;
static uint32_t referenceMs=0;
// Seconds of quiet still owed at the end of the last waveform. Drawing time
// never counts as rest. Keep partial intervals, but never bank more than BURST.
static uint16_t restDebt=0;
static bool recovering=false;
static uint32_t ageSeconds(){return secondsAtBoot+(millis()-referenceMs)/1000;}
static uint16_t debtAfter(uint32_t age){return age<restDebt ? restDebt-age : 0;}
static uint8_t occupied(uint16_t seconds){return (seconds+REST-1)/REST;}
static uint8_t changesLeft(uint32_t age){
  if(recovering&&age<REST)return 0;
  return BURST-occupied(debtAfter(age));
}
static uint32_t waitSeconds(uint8_t needed=1){
  const uint32_t age=ageSeconds(),debt=debtAfter(age),limit=(BURST-needed)*REST;
  const uint32_t wait=debt>limit ? debt-limit : 0;
  if(recovering&&age<REST&&wait<REST-age)return REST-age;
  return wait;
}
static void restoreChanges(){
  recovering=prefs.getBool("uncertain",false);
  restDebt=prefs.getUShort("restDebt",0);
  if(restDebt>BURST*REST){restDebt=BURST*REST;return;}
  // Earlier firmware stored only completed cycles. Allow for one interrupted
  // attempt on migration. A new-format record already includes that attempt.
  const unsigned used=prefs.getUChar("changes",prefs.isKey("hash")?1:0);
  if(!restDebt||(!recovering&&occupied(restDebt)!=used)){
    restDebt=used>=BURST ? BURST*REST : (used+unsigned(recovering))*REST;
  }
}
static String sha(const uint8_t* data,size_t size) {
  uint8_t digest[32];size_t n;
  if(psa_hash_compute(PSA_ALG_SHA_256,data,size,digest,sizeof(digest),&n)!=PSA_SUCCESS || n!=32)return "";
  const char* hex="0123456789abcdef";
  String s;s.reserve(64);
  for(uint8_t b:digest){s+=hex[b>>4];s+=hex[b&15];}
  return s;
}
static bool frameOK(const uint8_t* data,const String& digest) {
  if(!data || digest.length()!=64 || sha(data,FRAME)!=digest)return false;
  for(size_t i=0;i<FRAME;i++){
    uint8_t a=data[i]>>4,b=data[i]&15;
    if(a==4||b==4||a>6||b>6)return false;
  }
  return true;
}
// The Spectra 6 cycle can exceed the library's default busy timeout.
class Panel : public GxEPD2_730c_GDEP073E01 {
 public:
  Panel():GxEPD2_730c_GDEP073E01(10,11,12,BUSY_PIN){_busy_timeout=60000000;}
};
static Panel screen;
static SPIClass hspi(HSPI);
static bool drivePanel(const uint8_t* packed) {
  digitalWrite(LED_PIN,LOW);
  // The installed SD card shares SCK/MOSI. Power it with CS high before any clocks.
  constexpr int SD_CS=14,SD_DET=15,SD_EN=16;
  pinMode(SD_CS,OUTPUT);digitalWrite(SD_CS,HIGH);
  pinMode(SD_DET,INPUT_PULLUP);
  pinMode(SD_EN,OUTPUT);digitalWrite(SD_EN,HIGH);
  delay(50);
  hspi.begin(7,-1,9,-1);
  screen.selectSPI(hspi,SPISettings(1000000,MSBFIRST,SPI_MODE0));
  // GxEPD2 may consume the entire BUSY pulse inside writeNative() or refresh().
  static bool pulse;
  screen.setBusyCallback([](const void*){pulse=true;delay(1);});
  bool done=false;
  uint32_t elapsed=0;
  for(unsigned attempt=1;attempt<=2;attempt++){
    // init() still resets the chip. initial=false prevents a second reset inside
    // writeNative() from undoing the E6 settling delay. We always send all 800 × 480.
    screen.init(0,false,20,false);
    pinMode(BUSY_PIN,INPUT_PULLUP);
    delay(50);
    pulse=false;
    const uint32_t powerStart=millis();
    screen.writeNative(packed,nullptr,0,0,800,480,true,false,false);
    const bool powered=pulse;
    Serial.printf("Panel init %u power BUSY %u in %u ms\n",attempt,unsigned(powered),unsigned(millis()-powerStart));
    if(digitalRead(BUSY_PIN)==LOW || millis()-powerStart>=60000)break;
    if(!powered){
      // No power-on acknowledgement yet. Reinitialise before issuing any refresh.
      screen.hibernate();
      delay(100);
      continue;
    }
    pulse=false;
    const uint32_t start=millis();
    screen.refresh(false);
    // On the E1002 BUSY can release after just 6 ms. Keep watching for the
    // actual waveform before sending power-off, including after an early pulse.
    const uint32_t driverMs=millis()-start;
    elapsed=pulse?driverMs:0;
    while(millis()-start<60000){
      const uint32_t t=millis()-start;
      if(digitalRead(BUSY_PIN)==LOW)elapsed=t;
      else if(t>=1500 && t-elapsed>=50)break;
      delay(5);
    }
    if(millis()-start>=60000 || digitalRead(BUSY_PIN)==LOW)break;
    screen.hibernate();
    done=elapsed>=4000 && elapsed<60000;
    if(driverMs<4000)Serial.printf("Panel BUSY driver %u ms, last active %u ms\n",unsigned(driverMs),unsigned(elapsed));
    // Retry only a missed start or a millisecond glitch on a working BUSY line.
    if(elapsed>20||!powered||driverMs>=1500||attempt==2)break;
    Serial.println("Panel no sustained refresh BUSY, retrying once");
    delay(100);
  }
  screen.end();
  pinMode(SD_CS,INPUT);
  digitalWrite(SD_EN,LOW);
  digitalWrite(LED_PIN,HIGH);
  Serial.printf("Panel %s %u ms\n",done?"OK":"BUSY ERROR",elapsed);
  return done;
}
static bool drawFrame(const uint8_t* packed){
  const uint32_t age=ageSeconds();
  if(!changesLeft(age))return false;
  // Persist exactly one charge before driving the panel. Rebooting during the
  // waveform keeps this charge and starts a separate, full safety pause.
  const uint16_t next=debtAfter(age)+REST;
  if(!prefs.putUShort("restDebt",next))return false;
  const bool done=drivePanel(packed);
  restDebt=next;
  secondsAtBoot=0;referenceMs=millis();
  recovering=true; // Cleared only after the frame and its timestamp commit.
  return done;
}
// Write the inactive copy before touching the panel. NVS commits the new slot only after BUSY.
static String framePath(uint8_t slot){return slot?"/b.frame":"/a.frame";}
RTC_DATA_ATTR static AirOverlay air={};
static Notice currentNotice(){return Notice(prefs.getUChar("notice",0));}
static String visibleHash(){return prefs.getBool("uncertain",false)||currentNotice()!=Notice::None?String(""):prefs.getString("hash","");}
static bool displayImage(const uint8_t* data,const String& digest,const String& layout,bool force=false,Notice notice=Notice::None) {
  if((!storageReady&&notice!=Notice::Charge)||!frameOK(data,digest))return false;
  if(!force&&visibleHash()==digest&&ageSeconds()<CARE)return true;
  if(waitSeconds())return false;
  // Never commit an alert over the last clean picture or acknowledge it as someone's post.
  const Notice previous=currentNotice();
  // A forced redraw of the same clean frame already verified the slot locally.
  const bool store=notice==Notice::None&&(prefs.getString("hash","")!=digest||
    (!force&&(prefs.getBool("uncertain",false)||previous==Notice::Wifi||previous==Notice::Service)));
  uint8_t slot=prefs.getUChar("slot",0);
  if(store){
    slot^=1;
    File f=LittleFS.open(framePath(slot),"w");
    if(!f)return false;
    bool good=f.write(data,FRAME)==FRAME;
    f.close();
    if(!good)return false;
  }
  if(!prefs.putBool("uncertain",true))return false;
  // A reset mid-waveform must leave a durable instruction to restore the clean slot.
  if(notice==Notice::Air&&!prefs.putUChar("notice",uint8_t(notice)))return false;
  if(!drawFrame(data))return false;
  // Keep the old rounded counter readable by a rollback firmware.
  const uint8_t used=occupied(restDebt);
  if(prefs.getUChar("changes",0)!=used&&!prefs.putUChar("changes",used))return false;
  if(store){
    if(!prefs.putUChar("slot",slot) || !prefs.putString("hash",digest) || !prefs.putString("layout",layout))return false;
  }
  time_t now=time(nullptr);
  if(previous==Notice::Air&&notice!=Notice::Air){
    air.dismiss();
    // An offline cold boot may have lost wall time. Start the pause at the next sync.
    if(!prefs.putULong64("airEnd",now>=1700000000?now:1))return false;
  }
  if(currentNotice()!=notice&&!prefs.putUChar("notice",uint8_t(notice)))return false;
  // A USB/offline refresh without a clock supersedes the old panel's timestamp too.
  if(!prefs.putULong64("refreshed",now>1700000000?now:0))return false;
  if(!prefs.putBool("uncertain",false))return false;
  recovering=false;
  return true;
}
static bool blankPanel(){
  Buf blank(FRAME);
  if(!blank.data)return false;
  memset(blank.data,0x11,FRAME);
  return displayImage(blank.data,sha(blank.data,FRAME),"full");
}
static bool storedFrame(uint8_t* dest){
  auto file=LittleFS.open(framePath(prefs.getUChar("slot",0)),"r");
  if(file&&file.size()==FRAME&&file.read(dest,FRAME)==FRAME&&frameOK(dest,prefs.getString("hash","")))return true;
  // Keep the physical image. Ask for a fresh copy even when the server hash is unchanged.
  if(prefs.isKey("hash")&&!prefs.getBool("uncertain",false))prefs.putBool("uncertain",true);
  return false;
}
static bool refreshStored(){
  const Notice notice=currentNotice();
  const String hash=notice==Notice::Air||notice==Notice::Charge?prefs.getString("hash",""):visibleHash();
  if(!storageReady||hash.isEmpty()||waitSeconds())return false;
  Buf copy(FRAME);
  return copy.data&&storedFrame(copy.data)&&displayImage(copy.data,hash,prefs.getString("layout","full"),true);
}
static bool showNotice(Notice kind){
 if(kind==Notice::Air)return false;
 if(currentNotice()==kind&&!prefs.getBool("uncertain",false)&&(ageSeconds()<CARE||kind==Notice::Charge))return true;
 if(waitSeconds())return false;
 Buf page(FRAME);
 if(!page.data)return false;
 NoticePage canvas(page.data);
 if(kind==Notice::Charge)canvas.charge();
 else{
  if(!storageReady)return false;
  Buf clean(FRAME);
  if(clean.data&&storedFrame(clean.data))canvas.card(clean.data,prefs.getString("layout","full"));
  canvas.banner(kind);
 }
 return displayImage(page.data,sha(page.data,FRAME),"full",true,kind);
}
static void maintainPanel(){
  if(ageSeconds()<CARE||!storageReady)return;
  // A charge notice stays until the device has power to resume.
  if(currentNotice()!=Notice::None&&currentNotice()!=Notice::Air){showNotice(currentNotice());return;}
  Buf copy(FRAME);
  if(!copy.data)return;
  if(!storedFrame(copy.data))return;
  String layout=prefs.getString("layout","full");
  // Offline for a day: preserve the card and blank the stale dashboard area.
  if(layout!="full"){
    const int left=layout=="bottom"?80:0,top=layout=="right"?60:0;
    const int w=layout=="bottom"?640:600,h=w*3/5;
    for(int y=0;y<480;y++)for(int x=0;x<800;x+=2)
      if(y<top||y>=top+h||x<left||x>=left+w)copy.data[y*400+x/2]=0x11;
  }
  displayImage(copy.data,sha(copy.data,FRAME),"full",true);
}
