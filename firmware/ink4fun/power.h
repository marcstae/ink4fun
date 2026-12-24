#pragma once
#include <Wire.h>
#include <esp_sleep.h>
#include <driver/rtc_io.h>

static int readRegister(uint8_t reg){
 Wire.beginTransmission(0x6b);
 Wire.write(reg);
 if(Wire.endTransmission(false)!=0 || Wire.requestFrom(0x6b,1)!=1)return -1;
 return Wire.read();
}
static int8_t powerSource=-1,chargerId=-1;
static void checkPower(){
 powerSource=-1;
 int id=readRegister(0x0b);
 if(id<0)return;
 chargerId=id;
 if((id&0x78)!=0x40)return;  // SY6974B part code, other revisions stay conservative
 int bus=readRegister(0x0a),pg=readRegister(8);
 if(bus>=0&&pg>=0)powerSource=((bus&128)&&(pg&4))?1:0;
}
static int battery(){
 pinMode(21,OUTPUT);digitalWrite(21,HIGH);delay(10);
 analogReadResolution(12);analogSetPinAttenuation(1,ADC_11db);
 int sum=0;
 for(int i=0;i<8;i++)sum+=analogReadMilliVolts(1);
 digitalWrite(21,LOW);
 int mv=sum/4;
 if(mv<2500||mv>4650)return -1;
 constexpr int v[]={3300,3600,3700,3750,3800,3850,3950,4050,4150},p[]={0,8,20,35,50,62,75,88,100};
 if(mv<=v[0])return 0;
 for(int i=1;i<9;i++)if(mv<=v[i])return p[i-1]+(mv-v[i-1])*(p[i]-p[i-1])/(v[i]-v[i-1]);
 return 100;
}
// A key wedged in a bag would otherwise wake the ESP immediately on every sleep.
RTC_DATA_ATTR static uint64_t stuckKeys=0;
static void goSleep(uint32_t seconds){
  digitalWrite(LED_PIN,HIGH);gpio_hold_en((gpio_num_t)LED_PIN);
  const uint64_t keys=((1ULL<<KEY_L)|(1ULL<<KEY_R)|(1ULL<<KEY_M))&~stuckKeys;
  for(int pin:{KEY_L,KEY_R,KEY_M}){
    rtc_gpio_pullup_en((gpio_num_t)pin);rtc_gpio_pulldown_dis((gpio_num_t)pin);
  }
  if(keys)esp_sleep_enable_ext1_wakeup(keys,ESP_EXT1_WAKEUP_ANY_LOW);
  if(stuckKeys&&!seconds)seconds=300;
  secondsAtBoot=ageSeconds();
  if(seconds)esp_sleep_enable_timer_wakeup(uint64_t(seconds)*1000000);
  Serial.printf("Sleep %u s\n",seconds);
  Serial.flush();
  WiFi.mode(WIFI_OFF);
  esp_deep_sleep_start();
}
