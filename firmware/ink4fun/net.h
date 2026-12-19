#pragma once
#include <Arduino.h>
// Reject oversized bodies even when HTTP is chunked or lacks Content-Length.
struct Buf final : Stream {
  uint8_t* data;
  size_t cap, len = 0;
  bool failed = false;
  explicit Buf(size_t n) : data((uint8_t*)ps_malloc(n)), cap(n) {}
  ~Buf(){free(data);}
  Buf(const Buf&) = delete;
  size_t write(const uint8_t* src, size_t size) override {
    if (!data || size > cap-len) {failed=true;return 0;}
    memcpy(data+len,src,size);
    len+=size;return size;
  }
  size_t write(uint8_t b) override {return write(&b,1);}
  int available() override {return 0;}
  int read() override {return -1;}
  int peek() override {return -1;}
  void flush() override {}
};
