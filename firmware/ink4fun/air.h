#pragma once
#include <stdint.h>
#include <string.h>

// Plain RTC data only. ageSeconds() already measures time since the panel finished,
// including deep sleep. Losing the RTC record means "restore the card".
struct AirOverlay {
  static constexpr uint32_t duration=15*60, pause=3*3600;
  char card[16],hash[65];

  static bool validCard(const char* id){
    if(!id)return false;
    if(!strcmp(id,"white"))return true;
    if(strlen(id)!=15)return false;
    for(;*id;++id)if(!(*id>='a'&&*id<='z')&&!(*id>='0'&&*id<='9'))return false;
    return true;
  }
  static bool validHash(const char* value){
    return value&&strlen(value)==64&&strspn(value,"0123456789abcdef")==64;
  }
  void start(const char* id,const char* digest){
    if(!validCard(id)||!validHash(digest)){dismiss();return;}
    memcpy(card,id,strlen(id)+1);
    memcpy(hash,digest,sizeof hash);
  }
  void dismiss(){card[0]=hash[0]=0;}
  uint32_t remaining(uint32_t age) const {
    return age<duration&&card[0]&&!card[15]&&!hash[64]&&validCard(card)&&validHash(hash)?duration-age:0;
  }
};
