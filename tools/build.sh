#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
board="esp32:esp32:esp32s3:FlashSize=32M,PSRAM=opi,PartitionScheme=app5M_little24M_32MB,CDCOnBoot=default,FlashMode=qio,UploadSpeed=460800,CPUFreq=240"
version="${FW_VERSION:-$(date +%s)}"
py="${PYTHON:-.venv/bin/python}"
mkdir -p .build/fw
"$py" tools/ota_tool.py header --version "$version" --out firmware/eink2love/ota_build.h
arduino-cli compile --jobs 5 --fqbn "$board" --output-dir "$PWD/.build/fw" firmware/eink2love
nm=$(find "$HOME/Library/Arduino15/packages/esp32/tools/esp-x32" -name xtensa-esp32s3-elf-nm | sort | tail -1)
"$nm" .build/fw/eink2love.ino.elf | grep ' T verifyRollbackLater$'
echo "$version" > .build/fw/version.txt
"$py" tools/ota_tool.py pack --version "$version" --bin .build/fw/eink2love.ino.bin --out-dir .build/release
"$py" tools/ota_tool.py verify --dir .build/release --bin .build/fw/eink2love.ino.bin
