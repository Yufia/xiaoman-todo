#!/usr/bin/env bash
# 在 macOS 上编译「未签名」IPA：不依赖 Apple Developer 账号，产物需用 Sideloadly / AltStore 等重签安装。
# 上架 App Store 请在 Xcode 中配置签名并 Archive。
set -euo pipefail
cd "$(dirname "$0")"

APP_NAME="XiaomanTodo"
SCHEME="XiaomanTodo"
VERSION="3.5.0"

if ! command -v xcodegen >/dev/null 2>&1; then
  echo "缺少 XcodeGen，请先执行：brew install xcodegen" >&2
  exit 1
fi

if command -v node >/dev/null 2>&1; then
  (cd .. && node scripts/sync-web.js)
fi

xcodegen generate
rm -rf build
mkdir -p build

xcodebuild \
  -project "${APP_NAME}.xcodeproj" \
  -scheme "${SCHEME}" \
  -configuration Release \
  -sdk iphoneos \
  -derivedDataPath build/DerivedData \
  CODE_SIGNING_ALLOWED=NO \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGN_IDENTITY="" \
  build

APP_PATH="build/DerivedData/Build/Products/Release-iphoneos/${APP_NAME}.app"
if [ ! -d "${APP_PATH}" ]; then
  echo "未找到编译产物：${APP_PATH}" >&2
  exit 1
fi

mkdir -p build/Payload
cp -R "${APP_PATH}" build/Payload/
(cd build && zip -qry "../${APP_NAME}-${VERSION}-unsigned.ipa" Payload)
rm -rf build/Payload

echo "未签名 IPA 已生成：$(pwd)/${APP_NAME}-${VERSION}-unsigned.ipa"
