# 小满待办 3.5.0 · 全平台版

把今天，过得刚刚好。

3.5 版在 Windows 桌面版（便签 / 日历 / 桌宠）之外，新增了一套**移动优先的全平台版本**：同一份离线网页应用（PWA），既可以装进 iPhone / iPad、Android、鸿蒙手机与平板的桌面，也提供了三个原生壳工程，按各平台的方式打包。

| 平台 | 形态 | 3.5.0 提供的产物 | 状态 |
| --- | --- | --- | --- |
| **Web / PWA** | 浏览器直接打开、可安装到主屏幕、离线可用 | `XiaomanTodo-3.5.0-web.zip` | ✅ 已在本机 Edge（Chromium）完整走查 89 项断言，含离线刷新 |
| **Android** | 原生 WebView 壳（Java），离线本地资源 | `XiaomanTodo-3.5.0-android.apk`（约 0.25 MB） | ✅ 已用 Android 14 SDK（API 34）实际编译、对齐、v2/v3 签名并校验 |
| **iOS / iPadOS** | Swift + WKWebView 壳，XcodeGen 工程 | `XiaomanTodo-3.5.0-ios-project.zip`（完整源码工程，无预编译 IPA） | ⚠️ 工程完整，需在 macOS + Xcode 中编译签名（本机为 Windows，未编译） |
| **鸿蒙 HarmonyOS** | ArkTS Stage 工程 + ArkWeb 承载离线网页 | `XiaomanTodo-3.5.0-harmonyos-project.zip`（完整 DevEco 工程，无预编译 HAP） | ⚠️ 工程完整，需在 DevEco Studio 中编译签名（本机无 DevEco / 鸿蒙 SDK，未编译） |
| **Windows** | Electron 桌面版（第三版能力） | `XiaomanTodo-Setup-3.5.0.exe`、`XiaomanTodo-Portable-3.5.0.exe` | ✅ 与原第三版同一套代码与打包流程 |

> 说明：iOS 的 `.ipa` 只能在 macOS + Xcode 上签名生成，鸿蒙的 `.hap` 依赖 DevEco Studio 与华为签名配置；这台构建机是 Windows，也没有对应的 SDK，因此这两个平台交付的是**可直接打开编译的完整工程**，而不是编好的安装包。网页版本身就支持 iOS Safari / 鸿蒙浏览器的「添加到主屏幕」，不装原生包也可以立即使用。

---

## 一、全平台版能做什么

3.5 版以第三版（v3.0.0）的待办规则为基线，把最常用的「记一件事 → 到点提醒 → 做完」搬到了手机上：

- **便签**：快速输入回车即记；四档基础重要程度；今天 / 明天 / 挑一天；完整新建抽屉可填备注、具体时间、提醒方式；按生效优先级智能排序。
- **自动升级**：和桌面版完全同源的四档规则——距截止 ≤ 24 小时或已逾期 → 重要且紧急；≤ 72 小时 → 标记紧急。卡片上会显示「↑ 自动升级」。
- **自动顺延**：未完成且日期早于今天的待办，自动出现在今天，并显示「顺延 N 天 · 原定 X 月 X 日」；点过去日期可看到「已顺延至今天」分组。
- **日历**：周一起始的月历，42 格；每格用优先级颜色圆点表示当天任务；下方详情按「待办 / 已顺延至今天 / 已完成」分组，可直接加一条、完成或编辑。
- **到点提醒**：应用打开或后台运行时，到点弹出顶部提醒卡片，可「完成」「稍后 10 分钟」「知道了」；多个提醒排队逐个弹出，同一提醒只触发一次（15 分钟容错窗）。
- **系统通知**（可选）：在「我的」里授权开启，退到后台/锁屏时由系统通知提醒（需 HTTPS 或 localhost；iOS 需先添加到主屏幕且系统 16.4+；Android Chrome / 鸿蒙浏览器授权即可）。
- **四款外观**：默认（奶油纸 + 鼠尾草绿）、春节、冬天、羊年，与桌面版同一套色板。
- **数据与备份**：数据只存在本机；可导出 JSON 备份、导入备份（兼容桌面版导出的 `tasks` 核心字段）；删除支持二次确认与 5 秒撤销；已完成可折叠 / 清空。
- **PWA**：可安装到主屏幕、离线可用（Service Worker 缓存）、适配刘海与底部手势条（`viewport-fit=cover` + `env(safe-area-inset-*)`）、底部抽屉在软键盘弹出时自动上移。
- **四款主题、响应式**：手机 320px 宽到桌面 1280px 宽都无横向溢出；桌面浏览器中呈现为居中的 540px 列。

3.5 全平台版**不包含**第四版之后桌面版才有的能力：多清单、子项、背景虚化、周期任务、专注计时、模板、看板、统计页等；这些仍属于 Windows 桌面版后续版本（v4.0.0 起）。

---

## 二、目录结构

```
platforms/
├─ web/                              PWA 源码（所有平台共用）
│  ├─ index.html                     单页应用：便签 / 日历 / 我的
│  ├─ manifest.webmanifest           PWA 清单
│  ├─ sw.js                          离线缓存 Service Worker
│  ├─ icon.svg                       应用图标源
│  ├─ css/app.css                    移动优先样式与四款皮肤
│  ├─ js/logic.js                    第三版逻辑的独立副本（浏览器全局 + Node 双用）
│  ├─ js/app.js                      界面、存储、提醒、导入导出、通知
│  └─ icons/                         PWA / iOS / favicon 图标
├─ android/                          Android 壳工程（Gradle + Java，无第三方依赖）
│  ├─ settings.gradle / build.gradle / gradle.properties
│  └─ app/
│     ├─ build.gradle                assets 直接引用 ../../web
│     └─ src/main/
│        ├─ AndroidManifest.xml
│        ├─ java/com/xiaomandesk/todo/MainActivity.java
│        └─ res/                     图标、主题、字符串
├─ ios/                              iOS 壳工程（XcodeGen 规范 + Swift + WKWebView）
│  ├─ project.yml                    XcodeGen 工程描述
│  ├─ build-unsigned-ipa.sh          macOS 上编译未签名 IPA 的脚本
│  └─ XiaomanTodo/
│     ├─ AppDelegate.swift
│     ├─ ViewController.swift        含 xiaoman:// 资源协议与 JS 桥
│     ├─ Info.plist
│     ├─ Assets.xcassets/            AppIcon 1024、启动背景色
│     └─ web/                        ← 由 sync-web.js 从 platforms/web 同步
├─ harmony/                          鸿蒙 Stage 工程（ArkTS + ArkWeb）
│  ├─ AppScope/                      app.json5、应用图标与名称
│  ├─ build-profile.json5 / hvigorfile.ts / oh-package.json5
│  ├─ hvigor/hvigor-config.json5
│  └─ entry/
│     └─ src/main/
│        ├─ module.json5
│        ├─ ets/entryability/EntryAbility.ets
│        ├─ ets/pages/Index.ets      Web 组件加载 rawfile/www
│        └─ resources/               图标、颜色、字符串；rawfile/www ← 同步自 platforms/web
├─ scripts/
│  ├─ sync-web.js                    同步 web/ → iOS 包内 web/、鸿蒙 rawfile/www
│  ├─ build-android.js               不依赖 Gradle 的 APK 直编脚本（JDK + Android SDK）
│  ├─ make-icons.js                  由 icon.svg 生成各平台 PNG 图标
│  └─ screenshots.js                 生成 README 里的手机界面截图
├─ tests/
│  ├─ web-e2e.js                     浏览器端到端测试（89 项断言）
│  └─ projects.test.js               工程清单静态校验（JSON5、路径、同步一致性）
└─ README.md                         本文件
```

同一份网页只维护 `platforms/web` 一处；改完后运行：

```bash
node platforms/scripts/sync-web.js
```

会同步到 `ios/XiaomanTodo/web` 与 `harmony/entry/src/main/resources/rawfile/www`。Android 不需要同步，`app/build.gradle` 把 `../../web` 直接作为 assets 源目录。

---

## 三、各平台使用与构建

### 1. Web / PWA（所有平台通用）

`platforms/web` 是纯静态文件，没有构建步骤。部署到任意 HTTPS 静态托管（GitHub Pages、对象存储、自己的服务器）即可；本地预览可用：

```bash
cd platforms/web
python -m http.server 8080
# 浏览器打开 http://localhost:8080
```

- **iPhone / iPad（Safari）**：打开页面 → 底部分享按钮 → 「添加到主屏幕」。桌面出现「小满待办」图标，全屏运行、离线可用；iOS 16.4 及以上可开启系统通知。
- **Android（Chrome / Edge）**：右上角菜单 → 「安装应用」或「添加到主屏幕」。
- **鸿蒙（华为浏览器）**：底部菜单 → 「添加到桌面 / 添加至」。
- **Windows / macOS 桌面浏览器**：地址栏右侧的安装图标即可安装为独立窗口应用。
- 没有 HTTPS 环境时，直接双击 `index.html` 也能使用全部功能（离线缓存与系统通知不可用；数据保存在该浏览器的本地存储）。

> 想让家人朋友直接打开链接使用：把 `platforms/web` 整个目录发布到 GitHub Pages 即可（本项目未擅自开启 Pages，需要时在仓库 Settings → Pages 里选择分支/目录，或直接把 zip 发给对方解压后打开）。

### 2. Android（APK 直接安装）

发布附件 `XiaomanTodo-3.5.0-android.apk` 是已经编译并签名的安装包（约 0.25 MB，v2/v3 签名，调试证书）：

1. 把 APK 传到手机（数据线、网盘、聊天工具均可），点击安装；首次需在系统里允许「安装未知来源应用」。
2. 或电脑连接手机后：`adb install -r XiaomanTodo-3.5.0-android.apk`。

- 系统要求：Android 7.0（API 24）及以上；界面由系统 WebView 渲染，建议 Android 10+ 或保持 WebView 为较新版本。
- 体积小是因为壳里只有约 16KB 的 Java 代码 + 约 230KB 的网页资源，渲染引擎用系统自带的 WebView。
- 功能：与网页版完全一致；已支持文件选择导入备份；导出备份调起系统分享面板（可发给文件管理器、邮箱、聊天工具等）。
- 重新编译：
  - **Android Studio**：打开 `platforms/android` 目录，同步 Gradle 后直接 Run / Build APK（需要 JDK 17、Android SDK 34）。`app/build.gradle` 使用 `../../web` 作为 assets，所以要保持整个 `platforms/` 目录结构。
  - **脚本直编（本机构建方式）**：
    ```bash
    ANDROID_SDK_ROOT=D:/android-sdk JAVA_HOME=D:/jdk17 \
      node platforms/scripts/build-android.js \
      --out out/XiaomanTodo-3.5.0-android.apk
    ```
    需要 SDK 里装有 `platforms;android-34` 与 `build-tools;34.0.0`。脚本依次执行 aapt2 → javac → d8 → jar 合并资源 → zipalign → apksigner，并自动校验签名与包信息。
- 上架 Google Play 需要自己生成 release 签名并打 AAB；当前 APK 用调试证书，仅用于直接安装体验。

### 3. iOS / iPadOS（macOS + Xcode）

需要：macOS 13+、Xcode 15+、[XcodeGen](https://github.com/yonaskolb/XcodeGen)（`brew install xcodegen`）。

```bash
# 在仓库根目录
node platforms/scripts/sync-web.js          # 确保 web 资源最新
cd platforms/ios
xcodegen generate                           # 生成 XiaomanTodo.xcodeproj
open XiaomanTodo.xcodeproj                  # 选择自己的 Team / Bundle ID 后运行到真机或模拟器
```

- 工程为 `WKWebView` 壳：`xiaoman://app/index.html` 自定义协议从包内 `web/` 目录读取离线文件，`localStorage` 持久化；`XiaomanBridge` 负责导出（分享 JSON 备份文件）与导入（系统文件选择器）。
- 最低系统 iOS 15.0（`project.yml` 里 `deploymentTarget` 可自行调整）；支持 iPhone 与 iPad，全屏适配安全区。
- 不想打开 Xcode 时，可在 macOS 上直接编未签名包：
  ```bash
  cd platforms/ios
  ./build-unsigned-ipa.sh          # 生成 build/XiaomanTodo-3.5.0-unsigned.ipa
  ```
  未签名 IPA 需要用 Sideloadly / AltStore 等工具用你自己的 Apple ID 重签后安装；上架 App Store 需要 Apple Developer 账号，在 Xcode 里配置签名并 Archive。
- **当前状态**：工程源码完整（Swift 文件、Info.plist、资源目录、XcodeGen 规范、图标），但本机是 Windows，无法运行 `xcodegen` / `xcodebuild`，因此没有预编译的 IPA，也未在 Xcode 中实际编译过。如编译遇到 SDK 版本或签名问题，按 Xcode 提示调整 Team / Bundle ID 即可，业务代码与网页版完全共用。

### 4. 鸿蒙 HarmonyOS（DevEco Studio）

需要：DevEco Studio 5.0 及以上（HarmonyOS NEXT，API 12 / 5.0.0 SDK）。

1. 打开 DevEco Studio → **Open** → 选择 `platforms/harmony` 目录，等待同步完成。
2. 打开 `entry/src/main/ets/pages/Index.ets`：一个 `Web` 组件加载 `$rawfile('www/index.html')`，开启 DOM Storage、JS、文件访问与数据库。
3. 在 **File → Project Structure → Signing Configs** 里勾选自动签名（登录华为账号即可；`build-profile.json5` 的 `signingConfigs` 故意留空，交给 IDE 生成）。
4. 选择模拟器或真机，点击 Run；或 **Build → Build Hap(s)/APP(s)** 生成已签名 HAP，路径一般为 `entry/build/default/outputs/default/entry-default-signed.hap`。
5. 修改网页后先在仓库根目录运行 `node platforms/scripts/sync-web.js`，再在 DevEco 里重新构建。

- 应用包名 `com.xiaomandesk.todo`，版本 `3.5.0`（versionCode `3500000`），支持 phone / tablet。
- **当前状态**：工程源码完整（Stage 模型清单、EntryAbility、Index 页面、资源与图标、rawfile/www 网页资源），但本机没有 DevEco Studio 与鸿蒙 SDK，未编译过 HAP；如你的 DevEco 版本对 `compatibleSdkVersion` / hvigor 版本有不同要求，按 IDE 提示一键迁移即可。

### 5. Windows 桌面版

3.5.0 的 `XiaomanTodo-Setup-3.5.0.exe` / `XiaomanTodo-Portable-3.5.0.exe` 与第三版（v3.0.0）功能一致：便签 + 日历 + 桌宠三形态、四款皮肤、6 种桌宠动作与自定义方案。桌面版完整说明见仓库根目录 [README.md](../README.md)。

---

## 四、测试与验证

```bash
# 浏览器端到端（需要本机 Edge 或 Chrome；脚本用 playwright-core）
NODE_PATH=<仓库>/node_modules node platforms/tests/web-e2e.js
# 或 npm 脚本：npm run test:web

# 工程静态校验（JSON5 可解析、清单引用的资源/页面/入口文件都存在、同步副本一致）
node platforms/tests/projects.test.js
```

`web-e2e.js` 共 **89 项断言**，覆盖：首次打开与空态、PWA manifest / 图标 / Service Worker、快速添加、自动升级、完整新建抽屉（日期、时间、提醒、规则提示）、编辑、完成与已完成折叠、二次确认删除与撤销、到点提醒卡片（知道了 / 稍后 10 分钟 / 再次到点 / 完成）、日历切月与回今天、跨天顺延与过去日期分组、四款皮肤持久化、系统通知开关与测试通知、统计、导出备份、导入备份（含非法 JSON 与空数据）、离线刷新、320px / 390px / 1280px 响应式、全程无脚本报错。

Android APK 已通过：`apksigner verify`（v2、v3 签名通过）、`zipalign -c 4` 对齐校验、`aapt2 dump badging`（包名 `com.xiaomandesk.todo`、versionName `3.5.0`、label 小满待办、minSdk 24 / targetSdk 34）、包内 `assets/` 路径全部为正斜杠。
Windows 3.5.0 成品安装包（`win-unpacked/小满待办.exe`）冒烟 7/7 通过：成品启动、便签与桌宠窗口、两条待办渲染、到点提醒气泡、「完成」写入完成态并同步界面、无控制台报错。

> 真实设备上的安装启动未在本机验证（没有 Android 手机/模拟器）；iOS 与鸿蒙工程未在对应 IDE 中编译。这三项属于当前交付的已知边界。

---

## 五、数据、备份与隐私

- 网页版 / 各原生壳的数据保存在各自 WebView 的 `localStorage`，键名 `xiaoman.mobile.v1`；不联网、不上传、不需要账号。
- 导出格式：
  ```json
  {
    "app": "xiaoman-todo",
    "platform": "mobile-pwa",
    "formatVersion": 1,
    "appVersion": "3.5.0",
    "exportedAt": "2026-12-31T08:00:00.000Z",
    "tasks": [ { "id": "…", "title": "…", "note": "", "basePriority": 2, "date": "2026-12-31", "time": null, "remindMode": "none", "completed": false, "completedAt": null, "createdAt": "…", "updatedAt": "…", "snoozeUntil": null } ],
    "settings": { "skin": "default", "notify": false }
  }
  ```
- 导入同时接受上述格式与桌面版导出的 JSON（读取顶层或 `data.tasks` 里的 `tasks`，只取标题、备注、基础优先级、日期、时间、提醒方式、完成状态等核心字段；桌面版的清单、子项、周期规则等 3.5 全平台版暂不识别）。导入是整库替换，会先弹出确认。
- 各平台的数据互不相通；换设备请用导出 / 导入。

## 六、已知限制

- 提醒依赖应用处于运行状态（前台或后台未被系统冻结）；应用被完全关闭后，到点的普通提醒不会补发。系统通知能力取决于浏览器 / 系统（iOS 需 PWA 且 16.4+，Android Chrome / 鸿蒙浏览器需授权并允许后台通知）。
- 全平台版按第三版功能集实现，不含多清单、子项、周期任务、专注计时、模板、看板、统计页与桌宠。
- iOS 工程未在本机编译；鸿蒙工程未在本机编译；Android APK 未在真机 / 模拟器上启动验证（仅完成编译、签名与包结构校验）。
- Android APK 使用调试证书，不能直接上架应用商店；iOS 需要 macOS 签名；鸿蒙需要 DevEco 签名。
- 没有云同步与多端实时同步。
