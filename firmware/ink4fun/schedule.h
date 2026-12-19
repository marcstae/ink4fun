#pragma once
#include <stdint.h>
#include <time.h>

static const char* TZ_CH="CET-1CEST,M3.5.0,M10.5.0/3";
constexpr uint32_t OFFLINE_GRACE=30*60;
constexpr int RESERVE=10;

// Use local wall time for both Swiss clock changes. The ESP's clock survives deep sleep.
static time_t nextAwake(time_t when){
 if(when<1700000000)return when;
 struct tm wall;
 localtime_r(&when,&wall);
 if(wall.tm_hour<1||wall.tm_hour>=5)return when;
 wall.tm_hour=5;wall.tm_min=0;wall.tm_sec=0;wall.tm_isdst=-1;
 return mktime(&wall);
}
static uint32_t batterySleep(time_t now,uint32_t seconds){
 return uint32_t(nextAwake(now+seconds)-now);
}
static bool updatePower(int source,int percent,time_t now){
 if(source==1)return percent==-1||(percent>=30&&percent<=100);
 // Leave time to download and confirm the new slot before the quiet period.
 return source==0&&percent>=50&&percent<=100&&now>=1700000000&&
        nextAwake(now)==now&&nextAwake(now+300)==now+300;
}
static bool updateDue(time_t now,int64_t last,uint32_t nap){
 return now>=1700000000&&nap>300&&(last>now||now-last>=86400);
}
static bool inReserve(bool usb,int percent,bool warned){
 return !usb && (percent<0?warned:percent<=(warned?15:RESERVE));
}
static uint32_t graceRemaining(int64_t& since,int64_t now){
 // Changing from uptime to an NTP clock must not turn a brief interruption into a long one.
 if(!since||now<since||(since<1700000000&&now>=1700000000))since=now;
 return now-since>=OFFLINE_GRACE?0:OFFLINE_GRACE-uint32_t(now-since);
}
