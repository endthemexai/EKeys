/**
 * sync-firmware — 把固件构建产物同步到 Web/public/firmware/，
 * 供 ESP Web Tools（<esp-web-install-button>）一键烧录使用。
 *
 * 前置条件（在 Firmware/ 目录执行，按顺序）：
 *   1. pio run -e esp32-s3-wroom-1-n16r8          → bootloader/partitions/firmware.bin
 *   2. pio run -e esp32-s3-wroom-1-n16r8 -t buildfs → spiffs.bin
 *   3. boot_app0.bin 取自 PlatformIO 全局包目录
 *
 * 偏移对应 Firmware/partitions-16MB.csv，与 manifest.json 保持一致。
 */

import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const destDir = join(here, "..", "public", "firmware");
const buildDir = join(here, "..", "..", "Firmware", ".pio", "build", "esp32-s3-wroom-1-n16r8");
const bootApp0 = join(
  homedir(),
  ".platformio",
  "packages",
  "framework-arduinoespressif32",
  "tools",
  "partitions",
  "boot_app0.bin",
);

// 名称 → 缺失时的补救提示
const parts = [
  ["bootloader.bin", "先在 Firmware/ 目录执行: pio run -e esp32-s3-wroom-1-n16r8"],
  ["partitions.bin", "先在 Firmware/ 目录执行: pio run -e esp32-s3-wroom-1-n16r8"],
  ["firmware.bin", "先在 Firmware/ 目录执行: pio run -e esp32-s3-wroom-1-n16r8"],
  ["spiffs.bin", "先在 Firmware/ 目录执行: pio run -e esp32-s3-wroom-1-n16r8 -t buildfs"],
  ["boot_app0.bin", "未找到 PlatformIO arduino-esp32 包，请先安装 ESP32 平台"],
];

mkdirSync(destDir, { recursive: true });

for (const [name, hint] of parts) {
  const src = name === "boot_app0.bin" ? bootApp0 : join(buildDir, name);
  try {
    copyFileSync(src, join(destDir, name));
    console.log(`ok   ${name}`);
  } catch {
    console.error(`FAIL ${name}  →  ${hint}`);
    process.exitCode = 1;
  }
}

if (process.exitCode) {
  console.error("\n部分镜像缺失，public/firmware/ 不完整，manifest 烧录会失败。");
} else {
  console.log(`\n已同步到 ${destDir}`);
}
