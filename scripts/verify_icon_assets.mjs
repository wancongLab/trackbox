#!/usr/bin/env node
// D-051: macOS 26+ 图标修复曾只进入公开副本，内部源码在后续重建时退回旧 ICNS。
// 把现代图标资源作为构建输入校验，避免再次静默发布带白玻璃托底的包。
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const sourceRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const iconsDir = join(sourceRoot, "src-tauri", "icons");
const expected = new Map([
  ["Assets.car", "d5b6c6d7beb289e4bed928d345624980321eec64e6fddb545cc5f8d73ba5ba86"],
  ["AppIcon.icon/icon.json", "fbb267efbc5feb36bd42f899c4d9a03dc2c2287f34b9cb463e63ae3d45d32dcf"],
  ["AppIcon.icon/Assets/cassette.png", "8e39a7b862b9e2275aa5eda6c5b3e2a91ab62ec29e678a1ce16755b3c2f53d55"],
]);

const errors = [];
for (const [relativePath, expectedHash] of expected) {
  const path = join(iconsDir, relativePath);
  if (!existsSync(path)) {
    errors.push(`missing ${path}`);
    continue;
  }
  const actualHash = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (actualHash !== expectedHash) {
    errors.push(`hash mismatch ${path}: ${actualHash}`);
  }
}

const configPath = join(sourceRoot, "src-tauri", "tauri.conf.json");
const config = JSON.parse(readFileSync(configPath, "utf8"));
const bundleIcons = Array.isArray(config.bundle?.icon) ? config.bundle.icon : [];
if (!bundleIcons.includes("icons/Assets.car")) {
  errors.push(`${configPath}: bundle.icon must include icons/Assets.car`);
}

if (errors.length > 0) {
  console.error("ICON ASSETS CHECK FAILED");
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}
console.log("ICON ASSETS CHECK OK: macOS 26+ layered icon inputs and bundle config are present");
