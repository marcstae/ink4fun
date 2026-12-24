// Seeed reTerminal E1002, 32 MiB flash / 8 MiB OPI PSRAM, Arduino ESP32 4.0.
#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include <WiFi.h>
#include <esp_mac.h>
#include <esp_timer.h>
#include <esp_ota_ops.h>
#include "net.h"
#include "ota.h"
#include "schedule.h"
#include "panel.h"
#include "power.h"
#include "climate.h"

SET_LOOP_TASK_STACK_SIZE(20*1024);
extern "C" bool verifyRollbackLater(){return true;}
Preferences prefs;
static RoomClimate climate;
static esp_timer_handle_t watchdog;
bool storageReady=false;
JsonDocument config;
String mac,serialLine;
int percent=-1,lastNet=0;
uint32_t nextPoll=0,manualUntil=0,serialUntil=0,nextPower=0,nap=1800;
bool paused=false;
RTC_DATA_ATTR bool maskInfos=false;
RTC_DATA_ATTR int64_t sleptAt=0;
RTC_DATA_ATTR int64_t lastOta=0;
RTC_DATA_ATTR unsigned failures=0;
RTC_DATA_ATTR int64_t outage=0;
static bool userWake=false,contact=false,hadWifi=false;
static bool before(uint32_t deadline){return deadline&&int32_t(deadline-millis())>0;}
static const char* powerMode(){return powerSource==1?"usb":before(manualUntil)?"live":powerSource==0?"battery":"unknown";}
static void info(){
 JsonDocument d;
 d["mac"]=mac;d["version"]=String(FW_VERSION);d["psram"]=ESP.getPsramSize();d["flash"]=ESP.getFlashChipSize();
 d["id"]=chargerId;d["power"]=powerMode();d["battery"]=percent;d["wait"]=waitSeconds();d["storage"]=storageReady;
 d["hash"]=visibleHash();d["paused"]=paused;d["connected"]=WiFi.status()==WL_CONNECTED;
 d["networks"]=config["wifi"].size();d["configured"]=config["key"].is<String>();
 d["full"]=maskInfos;d["ota"]=config["client"].is<String>()&&config["client"].as<String>().length()>0;
 d["slot"]=esp_ota_get_running_partition()->label;d["pending"]=otaPendingVerify();
 d["owner"]=config["owner"]|"";d["attempts"]=failures;d["age"]=ageSeconds();
 d["changesLeft"]=changesLeft(ageSeconds());d["widgetWait"]=waitSeconds(2);d["notice"]=uint8_t(currentNotice());
 Serial.print("E2L ");serializeJson(d,Serial);Serial.println();
}
static bool validConfig(JsonDocument& d){
 if(d["mac"].as<String>()!=mac||!d["wifi"].is<JsonArray>()||d["wifi"].size()>2)return false;
 String owner=d["owner"]|"";
 if(owner!=E2L_RECIPIENT&&owner!=E2L_SENDER)return false;
 if(!d["key"].is<String>()||d["key"].as<String>().length()!=64)return false;
 String host=d["host"]|"";
 if(host.length()&&(!host.startsWith("https://")||host.length()>150||host.indexOf('@')>=0||host.indexOf(' ',0)>=0))return false;
 for(char c:host)if(!isalnum((unsigned char)c)&&c!='.'&&c!='-'&&c!=':'&&c!='/')return false;
 for(const char* field:{"client","secret"}){
   String value=d[field]|"";
   if(value.length()>256)return false;
   for(char c:value)if(c<33||c>126)return false;
 }
 for(JsonObject net:d["wifi"].as<JsonArray>()){
   if(!net["ssid"].is<String>()||!net["pass"].is<String>())return false;
   size_t a=net["ssid"].as<String>().length(),b=net["pass"].as<String>().length();
   if(!a||a>32||b<8||b>63)return false;
 }
 return true;
}
static void receiveUsb(JsonDocument& msg){
 String hash=msg["hash"]|"",layout=msg["layout"]|"full";
 if(hash.length()!=64||layout=="air"||paused){Serial.println("E2L error");return;}
 if(waitSeconds()&&visibleHash()!=hash){Serial.println("E2L wait");return;}
 Buf image(FRAME);
 if(!image.data){Serial.println("E2L error");return;}
 Serial.println("E2L ready");
 Serial.setTimeout(2500);
 while(image.len<FRAME){
   size_t n=min(size_t(1024),FRAME-image.len);
   if(Serial.readBytes(image.data+image.len,n)!=n){Serial.println("E2L short");return;}
   image.len+=n;
   Serial.printf("E2L %u\n",unsigned(image.len));
 }
 bool result=displayImage(image.data,hash,layout);
 Serial.println(result?"E2L shown":"E2L error");
}
bool otaPowerReady(){
 checkPower();percent=battery();
 return updatePower(powerSource,percent,time(nullptr));
}
static void runUpdate(bool usb){
 if(!otaPowerReady()||(usb&&powerSource!=1)){
  if(usb)Serial.println("E2L wait");
  return;
 }
 lastOta=time(nullptr);
 OtaResult result=otaCheckAndInstall(config["client"]|"",config["secret"]|"");
 if(usb)Serial.println(result==OTA_INSTALLED?"E2L reboot":result==OTA_CURRENT?"E2L current":"E2L failed");
 if(result==OTA_INSTALLED){Serial.flush();delay(500);ESP.restart();}
}
static void processSerial(){
 while(Serial.available()){
  char ch=Serial.read();
  if(ch=='\r')continue;
  if(ch!='\n'){if(serialLine.length()<3900)serialLine+=ch;continue;}
  JsonDocument msg;
  bool good=serialLine.startsWith("!")&&!deserializeJson(msg,serialLine.c_str()+1);
  serialLine="";
  if(!good)continue;
  serialUntil=millis()+90000;
  String cmd=msg["cmd"]|"";
  if(cmd=="info"){info();continue;}
  if(msg["mac"].as<String>()!=mac){Serial.println("E2L mismatch");continue;}
  if(cmd=="configure"){
    msg.remove("cmd");
    String data;serializeJson(msg,data);
    if(!validConfig(msg)||data.length()>3600 || (prefs.getString("cfg","")!=data && !prefs.putString("cfg",data))){
      Serial.println("E2L error");continue;
    }
    config=msg;WiFi.disconnect(true);lastNet=0;nextPoll=0;
    Serial.println("E2L saved");
  }else if(cmd=="image")receiveUsb(msg);
  else if(cmd=="panel-check"){
    // A physical test only redraws the current card. Leave room for incoming post.
    if(powerSource!=1||paused||currentNotice()==Notice::Air||otaPendingVerify()||changesLeft(ageSeconds())<2){
      Serial.println("E2L wait");continue;
    }
    Serial.println(refreshStored()?"E2L shown":"E2L error");
    nextPoll=0;
  }
  else if(cmd=="ota-check"){
   esp_timer_restart(watchdog,600000000ULL);
   bool valid=otaCheckSerial(msg["size"]|0U);
   esp_timer_restart(watchdog,210000000ULL);
   Serial.println(valid?"E2L verified":"E2L rejected");
  }
  else if(cmd=="ota-update"){
   // A physical maintenance command can request an update before the first exchange.
   if(powerSource!=1||!storageReady||paused||currentNotice()==Notice::Air||otaPendingVerify()||WiFi.status()!=WL_CONNECTED||time(nullptr)<1700000000){
    Serial.println("E2L wait");continue;
   }
   runUpdate(true);
  }
  else if(cmd=="poll"){userWake=true;nextPoll=0;Serial.println("E2L polling");}
  else if(cmd=="live"){manualUntil=millis()+3600000;userWake=true;nextPoll=0;Serial.println("E2L live");}
 }
}
static void restoreAge(){
 restoreChanges();
 if(recovering&&!sleptAt)secondsAtBoot=0;
 int64_t now=time(nullptr);
 if(sleptAt>0&&now>sleptAt)secondsAtBoot+=uint32_t(min(int64_t(172800),now-sleptAt));
 sleptAt=0;
 if(!prefs.isKey("hash")&&!prefs.getBool("uncertain",false))secondsAtBoot=REST;
}
static void sleepNow(uint32_t t,bool localOnly=false){
 sleptAt=time(nullptr);
 if(t&&!localOnly&&powerSource!=1)t=batterySleep(sleptAt,t);
 // Even a failed poll or a quiet period must not strand the overlay overnight.
 if(t&&currentNotice()==Notice::Air){
  if(air.card[0])t=min(t,max<uint32_t>(1,air.remaining(ageSeconds())));
  else if(waitSeconds())t=min(t,waitSeconds());
 }
 goSleep(t);
}
static uint32_t quietRemaining(){
 if(powerSource==1||userWake||before(manualUntil)||otaPendingVerify())return 0;
 time_t now=time(nullptr);
 return uint32_t(nextAwake(now)-now);
}
static bool connectProfile(int idx){
 WiFi.disconnect();delay(40);
 JsonObject net=config["wifi"][idx].as<JsonObject>();
 WiFi.begin(net["ssid"].as<const char*>(),net["pass"].as<const char*>());
 uint32_t start=millis();
 while(millis()-start<13000){
  if(WiFi.status()==WL_CONNECTED)return true;
  if(Serial.available())break;
  delay(90);
 }
 return false;
}
static bool synchronize(){
 if(time(nullptr)<1700000000){
  configTzTime(TZ_CH,"ch.pool.ntp.org","time.google.com","pool.ntp.org");
  uint32_t start=millis();
  while(time(nullptr)<1700000000&&millis()-start<8500)delay(120);
 }
 if(time(nullptr)<1700000000)return false;
 const int64_t now=time(nullptr),last=prefs.getULong64("refreshed",0);
 if(!prefs.getBool("uncertain",false)){
  if(last>0&&last<=now){
   uint32_t age=uint32_t(min(int64_t(172800),now-last));
   if(age>ageSeconds()){secondsAtBoot=age;referenceMs=millis();}
  }else if(!last&&prefs.isKey("hash")){
   // Date the USB welcome frame once the first reliable clock becomes available.
   prefs.putULong64("refreshed",now-ageSeconds());
  }
 }
 return true;
}
static bool startRequest(NetworkClientSecure& tls,HTTPClient& http){
 tls.useBuiltinCACertBundle();tls.setHandshakeTimeout(10);
 http.setFollowRedirects(HTTPC_DISABLE_FOLLOW_REDIRECTS);
 http.setTimeout(12000);http.setAcceptEncoding("identity");http.setUserAgent("ink4fun/1");
 String host=config["host"].as<String>();
#ifdef PREVIOUS_APP_ORIGIN
 if(host==PREVIOUS_APP_ORIGIN)host=NEW_APP_ORIGIN;
#endif
 if(!http.begin(tls,host+"/api/device"))return false;
 http.addHeader("Authorization","Bearer "+config["key"].as<String>());
 return true;
}
static int confirm(const String& id,const String& hash,const String& proof){
 NetworkClientSecure tls;HTTPClient http;
 if(!startRequest(tls,http))return -1;
 JsonDocument doc;doc["id"]=id;doc["hash"]=hash;doc["proof"]=proof;doc["wait"]=waitSeconds();
 String body;serializeJson(doc,body);
 http.addHeader("Content-Type","application/json");
 int result=http.POST(body);http.end();
 Serial.printf("ACK %d\n",result);
 return result;
}
static bool canOfferAir(const String& visible){
 // Reserve a cycle for restoring the card and another for incoming post.
 if(userWake||before(serialUntil)||maskInfos||failures||!storageReady||otaPendingVerify()||
    changesLeft(ageSeconds())!=BURST||!AirOverlay::validHash(visible.c_str()))return false;
 const int64_t now=time(nullptr),end=prefs.getULong64("airEnd",0);
 if(now<1700000000)return false;
 if(end&&(end<1700000000||end>now)){prefs.putULong64("airEnd",now);return false;}
 if(now-end<AirOverlay::pause)return false;
 const time_t back=now+AirOverlay::duration+REST;
 return powerSource==1||(powerSource==0&&percent>=20&&percent<=100&&nextAwake(back)==back);
}
static void restoreExpiredAir(){
 if(currentNotice()!=Notice::Air||air.remaining(ageSeconds()))return;
 air.dismiss();
 refreshStored();
}
static bool requestPage(int& status,bool low,bool& replaced){
 NetworkClientSecure tls;HTTPClient http;
 if(!startRequest(tls,http))return false;
 const char* headers[]={"X-Card","X-Hash","X-Proof","X-Next","X-Layout","X-Gift"};
 http.collectHeaders(headers,6);
 const String visible=visibleHash();
 const bool holding=!low&&currentNotice()==Notice::Air&&air.remaining(ageSeconds());
 const bool offer=!low&&canOfferAir(visible);
 if(holding)http.addHeader("X-Air",air.card);
 else if(offer)http.addHeader("X-Air","ready");
 http.addHeader("X-Visible",holding?String(air.hash):visible);http.addHeader("X-Power",low?"low":powerMode());
 http.addHeader("X-Battery",String(percent));http.addHeader("X-Firmware",String(FW_VERSION));
 if(!low)climate.addHeaders(http);
 http.addHeader("X-Wait",String(waitSeconds()));
 http.addHeader("X-Widget-Wait",String(waitSeconds(2)));
 if(maskInfos)http.addHeader("X-Full","1");
 status=http.GET();
 if(low){http.end();return status==204;}
 String hash=http.header("X-Hash"),card=http.header("X-Card"),proof=http.header("X-Proof");
 String layout=http.header("X-Layout");bool gift=http.header("X-Gift")!="0";
 long next=http.header("X-Next").toInt();
 nap=(uint32_t)constrain(next,1L,25200L);
 const bool overlay=layout=="air";
 const bool ordinary=layout=="full"||layout=="right"||layout=="bottom"||layout=="both";
 const bool validAir=!gift&&AirOverlay::validCard(card.c_str())&&
   (status==200?offer&&hash!=visible:holding&&card==air.card&&hash==air.hash);
 if((status!=200&&status!=204)||(status==204&&holding&&!overlay)||next<=0||
    !AirOverlay::validHash(hash.c_str())||!AirOverlay::validHash(proof.c_str())||
    (overlay?!validAir:!ordinary||(!AirOverlay::validCard(card.c_str())&&card!="welcome"))){
  if(holding&&(status==200||status==204))air.dismiss();
  Serial.printf("Get HTTP %d\n",status);http.end();return false;
 }
 contact=true;
 climate.sent();
 if(overlay&&status==204){http.end();return true;}
 if(status==200){
   if(!overlay)air.dismiss();
   if(waitSeconds()&&hash!=visibleHash()){
    nap=min(nap,waitSeconds());http.end();return true;
   }
   Buf image(FRAME);
   // Check the actual clean copy before covering it. Reuse the download buffer.
   if(overlay&&(!image.data||!storedFrame(image.data))){http.end();return false;}
   int received=image.data?http.writeToStream(&image):-1;
   http.end();
   if(received!=int(FRAME)||image.failed)return false;
   if(overlay){
    if(!displayImage(image.data,hash,layout,true,Notice::Air))return false;
    air.start(card.c_str(),hash.c_str());
    int ack=confirm("air",hash,proof);
    if(ack==409){air.dismiss();replaced=true;}
    return ack==200;
   }
   if(!displayImage(image.data,hash,layout))return false;
   const int ack=confirm(card,hash,proof);
   if(ack==409)replaced=true;
   if(ack!=200)return false;
 }else{
   http.end();
   if(hash!=visibleHash())return false;
   if(ageSeconds()>=CARE||(powerSource!=1&&ageSeconds()+batterySleep(time(nullptr),nap)>=86400)){
    // The server still has this exact frame. Its info area is current.
    if(!refreshStored())return false;
   }
 }
 if(otaPendingVerify()&&storageReady&&visibleHash()==hash){
   otaConfirm();lastOta=time(nullptr);
 }
#ifdef PREVIOUS_APP_ORIGIN
 // Keep the stored address available to rollback firmware until the new server has answered.
 if(!otaPendingVerify()&&config["host"]==PREVIOUS_APP_ORIGIN){
   config["host"]=NEW_APP_ORIGIN;
   String data;
   if(validConfig(config)&&serializeJson(config,data)==measureJson(config)&&data.length()<=3600)
     prefs.putString("cfg",data);
 }
#endif
 if(!gift&&storageReady&&!before(serialUntil)&&!waitSeconds()&&!otaPendingVerify()&&
    updateDue(time(nullptr),lastOta,nap)&&updatePower(powerSource,percent,time(nullptr))){
   runUpdate(false);
 }
 return true;
}
static bool poll(int& status,bool low){
 // A new card can arrive during the waveform. Recheck once on the same connection
 // to Wi-Fi, before any local restoration, sleep or network-error backoff.
 bool replaced=false;
 if(requestPage(status,low,replaced))return true;
 return replaced&&requestPage(status,low,replaced);
}
static bool fetchPost(bool low){
 hadWifi=false;
 int count=config["wifi"].size();
 if(!count||!config["host"].as<String>().length())return false;
 if(!low)climate.sample(); // before radio warm-up, no additional wake or connection
 WiFi.mode(WIFI_STA);
 for(int i=0;i<count;i++){
  int idx=(lastNet+i)%count;
  if((i!=0||WiFi.status()!=WL_CONNECTED)&&!connectProfile(idx))continue;
  hadWifi=true;
  int status=0;
  if(!synchronize())continue;
  // On a cold start, the clock may only become valid after connecting to NTP.
  uint32_t quiet=quietRemaining();
  if(quiet){nap=quiet;return true;}
  if(poll(status,low)){
   lastNet=idx;
   if(prefs.getUChar("net",0)!=idx)prefs.putUChar("net",idx);
   return true;
  }
  if(status>=400||status==200||Serial.available())break;
 }
 return false;
}
static bool reservePower(){
 const bool warned=currentNotice()==Notice::Charge;
 if(!inReserve(powerSource==1,percent,warned)||otaPendingVerify())return false;
 air.dismiss();
 if((!warned||prefs.getBool("uncertain",false))&&percent>0){
  // Spend the last usable charge on the panel before powering the radio.
  WiFi.mode(WIFI_OFF);
  if(waitSeconds()){sleepNow(waitSeconds(),true);return true;}
  if(showNotice(Notice::Charge)&&percent>=6&&percent<=RESERVE&&!quietRemaining())fetchPost(true);
 }
 sleepNow(14400);
 return true;
}
static uint32_t pressedAt[3]={};
static uint64_t wakeKeys=0;
static void buttons(){
 int keys[]={KEY_R,KEY_M,KEY_L};
 const uint32_t now=max<uint32_t>(1,millis()); // zero means released
 for(int i=0;i<3;i++){
  const uint64_t bit=1ULL<<keys[i];
  const bool down=digitalRead(keys[i])==LOW;
  if(stuckKeys&bit){
   if(!down)stuckKeys&=~bit;
   continue;
  }
  const uint32_t held=pressedAt[i]?now-pressedAt[i]:0;
  if(held>=10000){
   if(down)stuckKeys|=bit;
  }else if(down){
   if(!pressedAt[i])pressedAt[i]=now;
   continue;
  }else if(i==0&&held>=5000){
   // Clear only on deliberate release. Continuous pressure must never erase a card.
   if(!paused&&!inReserve(powerSource==1,percent,currentNotice()==Notice::Charge)&&blankPanel()){
    paused=true;prefs.putBool("pause",true);
   }
  }else if((wakeKeys&bit)||held>35){
   // EXT1 records even a key released while the ESP was booting. Consume it once.
   if(paused){paused=false;prefs.putBool("pause",false);}
   if(i==2)manualUntil=millis()+3600000;
   if(i==1)maskInfos=!maskInfos;
   if(i==0||maskInfos)air.dismiss();
   userWake=true;
   nextPoll=0;
  }
  wakeKeys&=~bit;pressedAt[i]=0;
 }
}
static void protect(void*){
 esp_sleep_enable_timer_wakeup(300000000ULL);esp_deep_sleep_start();
}
void setup(){
 Serial.setRxBufferSize(8192);Serial.begin(115200);
 gpio_hold_dis((gpio_num_t)LED_PIN);pinMode(LED_PIN,OUTPUT);digitalWrite(LED_PIN,HIGH);
 for(int pin:{KEY_L,KEY_R,KEY_M}){rtc_gpio_deinit((gpio_num_t)pin);pinMode(pin,INPUT_PULLUP);}
 uint8_t raw[6];esp_read_mac(raw,ESP_MAC_WIFI_STA);
 char id[13];snprintf(id,sizeof id,"%02x%02x%02x%02x%02x%02x",raw[0],raw[1],raw[2],raw[3],raw[4],raw[5]);mac=id;
 if(!prefs.begin("love",false)||!psramFound()||psa_crypto_init()!=PSA_SUCCESS){Serial.println("Storage/PSRAM ERROR");delay(5000);goSleep(600);}
 WiFi.persistent(false);
 Wire.begin(39,40,100000);Wire.setTimeOut(20);checkPower();percent=battery();
 bool first=!prefs.getBool("fs",false);
 storageReady=LittleFS.begin(first);
 if(first&&storageReady)prefs.putBool("fs",true);
 restoreAge();
 if(currentNotice()!=Notice::Air||maskInfos||prefs.getBool("uncertain",false)||otaPendingVerify()||time(nullptr)<1700000000)
  air.dismiss();
 setenv("TZ",TZ_CH,1);tzset();
 paused=prefs.getBool("pause",false);
 if(prefs.isKey("cfg"))deserializeJson(config,prefs.getString("cfg",""));
 lastNet=prefs.getUChar("net",0);
 const auto cause=esp_sleep_get_wakeup_cause();
 if(cause==ESP_SLEEP_WAKEUP_EXT1){
   userWake=true;
   wakeKeys=esp_sleep_get_ext1_wakeup_status();
   if(paused){paused=false;prefs.putBool("pause",false);}
 }
 if(cause==ESP_SLEEP_WAKEUP_UNDEFINED)serialUntil=millis()+(config["key"].is<String>()?30000:300000);
 esp_timer_create_args_t watchdogArgs={};watchdogArgs.callback=&protect;watchdogArgs.name="guard";
 esp_timer_create(&watchdogArgs,&watchdog);esp_timer_start_once(watchdog,210000000ULL);
 info();
}
void loop(){
 if(!before(manualUntil))manualUntil=0;
 if(!before(serialUntil))serialUntil=0;
 static uint32_t pet=0;
 if(millis()-pet>10000){esp_timer_restart(watchdog,210000000ULL);pet=millis();}
 processSerial();
 if(!before(nextPower)){
  int previous=powerSource;
  checkPower();percent=battery();nextPower=millis()+10000;
  if(previous!=powerSource&&powerSource>=0)nextPoll=0;
 }
 buttons();
 if(pressedAt[0]||pressedAt[1]||pressedAt[2]){delay(15);return;}
 if(paused){sleepNow(0);return;}
 if(reservePower())return;
 // A reboot with an uncertain panel must allow a full rest before the confirming refresh.
 if(otaPendingVerify()&&millis()>(150+REST)*1000){esp_ota_mark_app_invalid_rollback_and_reboot();ESP.restart();}
 uint32_t quiet=quietRemaining();
 if(quiet){
  if(currentNotice()==Notice::Air){air.dismiss();restoreExpiredAir();}
  if(before(serialUntil)){delay(30);return;}
  sleepNow(quiet);return;
 }
 if(air.card[0]&&!air.remaining(ageSeconds())){air.dismiss();nextPoll=0;}
 if(!before(nextPoll)&&(!config["wifi"].size()||!config["host"].as<String>().length())){
  if(currentNotice()==Notice::Charge)refreshStored();
  restoreExpiredAir();
 }
 else if(!before(nextPoll)){
  contact=false;
  bool ok=fetchPost(false);
  userWake=false;
  if(ok)failures=0;else{failures=min(failures+1,6U);nap=min(7200U,300U<<min(4U,failures-1));}
  if(contact)outage=0;
  else if(!ok){
   uint32_t grace=graceRemaining(outage,time(nullptr));
   if(grace){
    nap=min(nap,grace);
    if(currentNotice()==Notice::Charge)refreshStored();
   }
   else if(waitSeconds())nap=min(nap,waitSeconds());
   else if(currentNotice()==Notice::None||currentNotice()==Notice::Charge||currentNotice()==Notice::Air||prefs.getBool("uncertain",false))
    showNotice(hadWifi?Notice::Service:Notice::Wifi);
  }
  // Prefer fresh post. If the network failed (or the deadline passed during the
  // request), the clean frame is still available without an Internet connection.
  restoreExpiredAir();
  if(uint32_t left=air.remaining(ageSeconds()))nap=min(nap,left);
  else if(currentNotice()==Notice::Air&&waitSeconds())nap=min(nap,waitSeconds());
  nextPoll=millis()+min<uint32_t>(ok?10U:min(300U,5U<<failures),nap)*1000;
 }
 maintainPanel();
 if(powerSource!=1&&!before(manualUntil)&&!before(serialUntil)&&!otaPendingVerify()&&!Serial.available()){
  if(!config["wifi"].size())nap=1800;
  uint32_t age=ageSeconds();
  if(age<CARE)nap=min(nap,CARE-age);
  sleepNow(max<uint32_t>(1,nap));
 }
 delay(15);
}
