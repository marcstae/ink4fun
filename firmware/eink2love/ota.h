// Firmware updates over the network: encrypted (AES-256-GCM) and signed (ECDSA P-256) on the Mac
// (tools/build.sh), checked before the new firmware is switched on.
#pragma once
#include <Arduino.h>

#if __has_include("ota_build.h")
#include "ota_build.h"  // version and keys, written for every build by tools/build.sh
#endif
#ifndef FW_VERSION
#define FW_VERSION 0UL  // built without tools/build.sh: no updates
#define FW_GIT ""
#define E2L_SENDER "noah"
#define E2L_RECIPIENT "mia"
#define E2L_OTA_BASE "https://ota.example.org/eink2love/"
#endif

enum OtaResult {
  OTA_OFF,        // not set up (no OTA_URL / keys)
  OTA_CURRENT,    // the server's release is checked and not newer
  OTA_HELD,       // a newer, checked release waits (battery, time, earlier failures, other key)
  OTA_ERROR,      // no valid manifest, or the download / a check failed
  OTA_INSTALLED,  // the new firmware is written and checked: restart to run it
};

bool otaPowerReady();
OtaResult otaCheckAndInstall(const String& clientId, const String& clientSecret);
// The running firmware is new and not confirmed yet (it is rolled back if it sleeps or restarts unconfirmed).
bool otaPendingVerify();
// Keep the running firmware: call once it has shown it works (online, update server reached, panel drawn).
void otaConfirm();
// Verify the same signed and encrypted release over USB without selecting or writing an app slot.
bool otaCheckSerial(size_t manifestBytes);
