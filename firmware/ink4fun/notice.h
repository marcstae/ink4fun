#pragma once
#include <Adafruit_GFX.h>
#include <Fonts/FreeSans12pt7b.h>
#include <Fonts/FreeSansBold12pt7b.h>

enum class Notice:uint8_t {None,Wifi,Service,Charge,Air};

// Compose locally in the native two-pixels-per-byte format, even with no WLAN or clock.
class NoticePage: public Adafruit_GFX {
 uint8_t* pixels;
 public:
 explicit NoticePage(uint8_t* dest):Adafruit_GFX(800,480),pixels(dest){memset(pixels,0x11,192000);}
 void drawPixel(int16_t x,int16_t y,uint16_t color) override {
  if(x<0||y<0||x>=800||y>=480)return;
  uint8_t& b=pixels[400*y+x/2];
  b=x&1?(b&0xf0)|color:(b&15)|(color<<4);
 }
 void card(const uint8_t* original,const String& layout){
  const int w=layout=="full"?800:layout=="bottom"?640:600, out=w>680?680:w;
  const int left=layout=="bottom"?80:0,top=layout=="right"?60:0;
  for(int y=0;y<out*3/5;y++)for(int x=0;x<out;x++){
   int col=left+(2*x+1)*w/(2*out),row=top+(2*y+1)*w/(2*out);
   uint8_t b=original[400*row+col/2];
   drawPixel((800-out)/2+x,(408-out*3/5)/2+y,col&1?b&15:b>>4);
  }
 }
 void banner(Notice kind){
  const bool charge=kind==Notice::Charge;
  fillRect(18,414,764,2,0);
  if(charge){
   for(int i=0;i<3;i++)drawRoundRect(43+i,437+i,43-2*i,24-2*i,4,0);
   fillRect(87,443,4,12,0);fillRect(49,443,5,12,3);
  }else{
   fillCircle(65,449,18,3);
   fillRoundRect(63,437,5,15,2,1);fillCircle(65,458,3,1);
  }
  setTextColor(0);setFont(&FreeSansBold12pt7b);setCursor(112,458);
  print(charge?"Akku fast leer":kind==Notice::Wifi?"Kein WLAN":"App nicht erreichbar");
  setFont(&FreeSans12pt7b);setCursor(412,458);
  print(charge?"Bitte USB-C anschliessen":"Automatischer Neuversuch");
 }
};
