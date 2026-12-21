#pragma once
#include <HTTPClient.h>
#include <Wire.h>

// E1002 SHT40 on GPIO 19/20. Wire (39/40) stays assigned to the charger.
class RoomClimate {
  static constexpr uint32_t interval=5*60*1000;
  static constexpr uint8_t address=0x44;
  uint32_t lastAttempt=0;
  bool attempted=false,pending=false;
  int temperature=0,humidity=0; // tenths of °C and % RH

  // Sensirion SHT4x datasheet §4.4. Each two-byte word has its own CRC-8.
  static bool validWord(const uint8_t* word){
    uint8_t crc=0xff;
    for(int i=0;i<2;i++){
      crc^=word[i];
      for(int bit=0;bit<8;bit++)crc=(crc<<1)^((crc&0x80)?0x31:0);
    }
    return crc==word[2];
  }
  bool measure(){
    Wire1.beginTransmission(address);
    bool written=Wire1.write(0xfd)==1; // single shot, high precision, heater off
    if(Wire1.endTransmission()!=0||!written)return false;
    delay(10);
    uint8_t raw[6];
    if(Wire1.requestFrom(address,sizeof raw)!=sizeof raw)return false;
    for(auto& byte:raw){
      int value=Wire1.read();
      if(value<0)return false;
      byte=value;
    }
    if(!validWord(raw)||!validWord(raw+3))return false;
    // Round once at the wire precision. SHT4x humidity has intentional overrange.
    int t=(1750*(raw[0]*256+raw[1])+32767)/65535-450;
    int h=(1250*(raw[3]*256+raw[4])+32767)/65535-60;
    if(t< -400||t>600)return false;
    temperature=t;
    humidity=h<0?0:h>1000?1000:h;
    return true;
  }

 public:
  // Ordinary RAM: measure on the first poll after sleep, throttle even failures in live mode.
  void sample(){
    uint32_t now=millis();
    if(attempted&&now-lastAttempt<interval)return;
    attempted=true;
    lastAttempt=now;
    pending=false;
    if(!Wire1.begin(19,20,100000))return;
    Wire1.setTimeOut(20);
    pending=measure();
    if(!pending){delay(10);pending=measure();}
    Wire1.end();
  }
  void addHeaders(HTTPClient& http) const {
    const uint32_t age=millis()-lastAttempt;
    if(!pending||age>=interval)return;
    http.addHeader("X-Temperature",String(temperature/10.0f,1));
    http.addHeader("X-Humidity",String(humidity/10.0f,1));
    http.addHeader("X-Climate-Age",String(age/1000));
  }
  // Keep the pair for a second WLAN profile or a retry, never replay a delivered sample.
  void sent(){pending=false;}
};
