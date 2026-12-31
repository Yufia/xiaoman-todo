# 小满待办

把今天，过得刚刚好。

一个常驻 Windows 桌面的待办小工具，由三种形态组成：**便签**、**日历**、**桌宠「满满」**。
它们共享同一份待办数据，任意一处修改，其余两处实时同步。

从 **3.5** 起同时提供**全平台版**：同一份离线网页应用（PWA），外加 Android / iOS / 鸿蒙三个原生壳工程，手机上也能记待办、到点提醒。

> **当前版本：第 3.5 版 · v3.5.0**（2026-12-31）—— 全平台适配：Web / PWA 离线应用 + Android 安装包（APK）+ iOS（Swift + WKWebView）工程 + 鸿蒙（ArkTS + ArkWeb）工程；Windows 桌面版功能与第三版（v3.0.0）一致。
> 更新记录见 [CHANGELOG.md](CHANGELOG.md)，全平台版详情见 [platforms/README.md](platforms/README.md)，安装包、APK 与工程压缩包在发布后可从 [Releases](https://github.com/Yufia/xiaoman-todo/releases) 下载。

![便签](screenshots/final/01-note.png)
![日历](screenshots/final/02-calendar.png)

## 三种形态

| 形态 | 作用 | 打开方式 |
| --- | --- | --- |
| 便签 | 随手记下待办，查看今天要做的事、完成进度 | 托盘图标单击 / 桌宠工具条 / 桌面快捷方式 |
| 日历 | 按日期安排待办，回看过去与未来；未完成的事项自动顺延到今天 | 便签右上角「日历」按钮 / 托盘菜单 / 桌宠工具条 |
| 桌宠「满满」 | 到点弹出气泡提醒，可一键「完成」或「稍后 10 分钟」 | 默认常驻桌面右下角，可在托盘菜单或便签底部开关 |

### 便签

- 顶部输入框随手记：输入内容后回车或点「＋」即可添加，默认落在今天。
- 快速添加条可先选**基础重要程度**、**日期**（今天 / 明天 / 挑一天），也可点「更多选项」打开完整弹窗。
- 列表按紧急程度智能排序，每条卡片显示生效后的优先级徽章、日期时间与提醒时间。
- 点击标题编辑，勾选圆圈标记完成；删除需要二次确认（再点一次才真正删除）。
- 底部展示今日进度、当前时间段的状态文案；「已完成」可折叠，支持一键清除。
- 右上角图钉切换窗口置顶，「×」只把便签隐藏到托盘，不会退出应用。

### 日历

![日历顺延](screenshots/final/03-calendar-rolled.png)

- 周一起始的月历网格，每格最多显示 2 条迷你待办，超出显示 `+N`。
- 右侧详情面板展示选中日期的「待办 / 顺延 / 完成」统计与列表，可直接添加、完成、编辑、删除。
- **自动顺延**：今天之前没做完的待办会自动出现在今天，并保留原定日期和顺延天数（卡片与日历格上带顺延标记）。
  点击过去日期时，可以看到哪些事「已顺延至今天」，也能在那里补完成或修改安排；在过去的日期上点「添加待办」默认加到今天。
- 已完成的待办回到它原定的日期，以完成状态显示，不再参与时限升级。

### 桌宠「满满」

![桌宠提醒](screenshots/final/05-pet-reminder.png)

- 到点后气鼓鼓地蹦跳举手，弹出提醒气泡：显示「到点提醒」、生效后的优先级徽章、标题、截止信息，以及
  「稍后 10 分钟」「完成」两个按钮。多件事同时到点会按队列逐个提醒。
- 点「完成」：待办标记完成，满满撒花、播放一声轻快的和弦并夸奖你（可在数据文件的 `settings.sound` 中关闭音效）。
- 点「稍后 10 分钟」：提醒时间推后 10 分钟，满满告诉你下一次来叫你的时间。
- 窗口本身点击穿透，只有鼠标移到满满、气泡或右侧工具条上时才可交互；按住满满可以拖动位置，位置会被记住。
- 鼠标移到满满身上时，右侧浮出六个快捷按钮：打开便签、打开日历、**桌宠动作**（星星）、换皮肤（调色盘）、安静 30 分钟 / 恢复提醒、隐藏桌宠。
- 安静模式下满满闭眼打盹，期间到点的提醒会被静默跳过（不会积压到恢复后补弹）；30 分钟后自动恢复，也可手动恢复。
- 平时会按你编排的「动作方案」自动表演或走到屏幕各个角落，详见下一节「桌宠动作」。

![桌宠安静模式](screenshots/final/09-pet-quiet.png)

## 桌宠动作

第三版给满满加上了 6 种原创动作，并允许你自己编排它什么时候做什么、走到哪里。入口：桌宠工具条的星星按钮，或系统托盘的「桌宠动作…」。

### 6 种动作

| 动作 | 表现 |
| --- | --- |
| **站立** | 原地轻轻摇晃，呼吸与眨眼照常 |
| **跳跃** | 蓄力—腾空—落地，双手欢呼，星星四散 |
| **嬉闹** | 扭来扭去拍毛线球，毛线球跟着弹跳、打转 |
| **捕鸟** | 一只原创小蓝鸟掠过窗口，满满蹲低身子、跃起去扑 |
| **区域走动** | 在当前位置附近左右来回散步，小碎步 + 摆手臂 + 摇尾巴，朝哪走就朝哪看 |
| **跨屏漫游** | 从最近的角落出发，顺时针走遍左上 / 右上 / 右下 / 左下与屏幕中央 |

![桌宠跳跃](screenshots/final/22-pet-action-jumping.png)
![桌宠嬉闹](screenshots/final/23-pet-action-playing.png)
![桌宠捕鸟](screenshots/final/24-pet-action-bird.png)
![桌宠走动](screenshots/final/25-pet-action-walking.png)

走动的窗口移动由主进程逐帧平滑完成，会自动避开任务栏和屏幕边界；透过透明点击穿透，移动时依然不挡桌面操作。

### 自定义动作方案

![桌宠动作设置](screenshots/final/20-behaviors-actions.png)

- **动作库**：6 个动作卡片可勾选是否进入「任意动作」的随机池（默认：站立 / 跳跃 / 嬉闹 / 捕鸟，避免一启动就满屏跑）；每个动作旁都有「试一下」，立刻让满满做给你看。
- **我的方案**：可叠加最多 12 个「环节」，从左到右 5 种添加模式：

| 环节模式 | 含义 |
| --- | --- |
| 任意动作 | 从上面勾选的动作里随机挑一个（不连续重复同一个） |
| 某一个动作 | 只做一个指定动作 |
| 两个动作 | 先做 A，紧接着再做 B |
| 动作 → 角落 | 用某个动作的姿态走到指定角落：左上 / 右上 / 左下 / 右下 / 屏幕中央 |
| 动作 → 巡游 | 用某个动作从最近的角落出发，顺时针走遍四个角落，最后到屏幕中央 |

- 每个环节都可以启用 / 停用、上移 / 下移、删除，或修改动作、目标角落与时长（2～30 秒）；点环节或窗口右上角的「试一下 / 现在执行」可以马上预览（无需先保存）。
- **自动轮换**：开关打开后，按方案里启用环节的顺序循环表演，每轮之间休息设定的间隔（5～180 秒，默认 15 秒）。
- 修改后点「保存并应用」写入 `settings.petBehaviors`，便签 / 日历 / 桌宠即时同步；「恢复默认」可回到初始方案。

![动作方案环节](screenshots/final/21-behaviors-steps.png)

### 什么时候会停下来

- **到点提醒优先**：不管正在跳跃、嬉闹还是走到半路，提醒一到立刻停下弹气泡；提醒处理完再继续自动轮换。
- **安静模式**：进入安静后动作立即停止、道具隐藏，满满闭眼打盹；休息结束再恢复。
- **手动拖动**：正在移动时被挪动窗口会自动原地让路，不会和拖动抢位置；拖着满满走完后也会先安静 12 秒再继续。
- 桌宠被隐藏时自动动作暂停，重新显示后再恢复；隐藏期间动作设置窗口会提示「桌宠已隐藏，显示后才会表演」。

## 皮肤

四款可切换皮肤，一次切换便签、日历、桌宠全部换装，并记住你的选择：

| 皮肤 | 主色 | 亮点 |
| --- | --- | --- |
| **默认** | 奶油纸色 · 鼠尾草绿 | 原来的小满 |
| **春节** | 喜庆红 · 金 · 暖橘 | 窗边「福」字小灯笼、红项圈金铃铛与「福」字坠饰、暖红纸面与金色胶带、标题旁「福」字印章 |
| **冬天** | 冬雪冷白 · 冰蓝 | 桌宠窗口飘雪，满满戴冰蓝围巾、头顶落雪、呼出白气；冷白冰蓝界面与雪花印章 |
| **羊年（2027）** | 春节红 · 金 | 满满套上完整羊年装扮：带环状棱纹的盘羊角、下垂羊耳、云朵羊毛帽与卷毛刘海、琥珀色横瞳、小羊鼻、金箍山羊胡、分趾羊蹄和短翘羊尾；灯笼与印章换成「羊」字（2027 为丁未羊年） |

- **换肤入口**：便签右上角调色盘按钮、桌宠工具条的「换皮肤」按钮（弹出四款面板，可即时对比）、或系统托盘的「皮肤」子菜单。
- 选择即时生效，三个窗口同步；保存在数据文件的 `settings.activeSkin`，重启后保持。
- 托盘图标随皮肤换色（默认绿 / 春节红 / 冬天蓝 / 羊年红金）。
- 皮肤中的灯笼、福 / 羊印章、雪花、围巾、羊角、羊毛卷、山羊胡与羊蹄全部是原创 CSS / SVG，不引入第三方素材。

![皮肤选择](screenshots/final/11-skin-picker.png)
![春节皮肤](screenshots/final/12-skin-spring.png)
![冬天皮肤](screenshots/final/13-skin-winter.png)
![羊年皮肤](screenshots/final/14-skin-goat-note.png)

![春节满满](screenshots/final/15-pet-spring.png)
![冬天满满](screenshots/final/16-pet-winter.png)
![羊年满满](screenshots/final/17-pet-goat.png)
![桌宠换肤面板](screenshots/final/18-pet-skin-panel.png)

![春节日历](screenshots/final/19-calendar-spring.png)

## 重要程度与自动升级

基础重要程度有四档（与 Eisenhower 矩阵一致）：

| 档位 | 含义 | 颜色 |
| --- | --- | --- |
| 重要且紧急 | 立即做 | 珊瑚红 |
| 重要不紧急 | 安排进日程 | 鼠尾草绿 |
| 不重要但紧急 | 尽快处理 | 琥珀色 |
| 不重要不紧急 | 有空再说 | 石灰灰 |

设置了日期或截止时间后，生效优先级会随**截止时间临近程度**自动变化（卡片徽章、排序、提醒气泡里显示的都是生效后的结果）：

- **设了具体时间**（截止到该时刻）：
  - 已过截止时间 → 重要且紧急（标记「已逾期」）
  - 距截止 ≤ 24 小时 → 重要且紧急
  - 距截止 ≤ 72 小时 → 至少「紧急」：不重要不紧急 → 不重要但紧急，重要不紧急 → 重要且紧急
  - 距截止 > 72 小时 → 保持基础重要程度
- **只设日期**（当天 23:59 截止）：
  - 已过截止 → 重要且紧急
  - 距截止 ≤ 72 小时（含当天）→ 至少「紧急」
  - 更远的日期 → 保持基础重要程度
- 未设置日期，或已完成的待办 → 按基础重要程度显示（已完成的事项不再升级）。

添加 / 编辑弹窗里会实时显示「按当前设置，生效优先级为……以及原因」，无需保存就能确认效果。

![添加待办弹窗](screenshots/final/04-note-add-modal.png)

## 提醒

- 支持「不提醒」「准时提醒」「提前 5 分钟 / 15 分钟 / 30 分钟 / 1 小时 / 1 天」；只设日期时可选「当天 09:00」「前一天 20:00」。
- 提醒到点时：桌宠弹出气泡、便签与日历顶部弹出带「完成」按钮的提示条，并发送一条系统通知（Windows 原生通知）。
- 提醒已创建的待办修改日期、时间或提醒方式后，会按新时间重新计算。
- 安静模式下不打扰；退出应用后重新打开，未到点的提醒仍然有效。

## 全平台版（Web / Android / iOS / 鸿蒙）

3.5 版把第三版的待办规则（四档优先级、随截止临近自动升级、未完成自动顺延、到点提醒、四款皮肤）做成一套**移动优先的离线网页应用**，并给 Android、iOS、鸿蒙各配了一个原生 WebView 壳工程。同一份网页只维护在 `platforms/web`，壳工程通过同步脚本引用，不重复实现业务逻辑。

| 平台 | 形态 | 3.5.0 附件 | 状态 |
| --- | --- | --- | --- |
| **Web / PWA** | 浏览器直接打开、可「添加到主屏幕」、离线可用 | `XiaomanTodo-3.5.0-web.zip`（约 0.19 MB） | ✅ 本机 Edge 完整走查 89 项断言，含离线刷新与 320 / 390 / 1280 响应式 |
| **Android** | 原生 WebView 壳（Java），离线本地资源 | `XiaomanTodo-3.5.0-android.apk`（约 0.24 MB，v2/v3 签名） | ✅ 已用 Android 14 SDK（API 34）实际编译、对齐、签名并校验包信息；未在真机 / 模拟器启动 |
| **iOS / iPadOS** | Swift + WKWebView 壳，XcodeGen 工程 | `XiaomanTodo-3.5.0-ios-project.zip`（约 0.36 MB，完整源码工程） | ⚠️ 工程完整，需在 macOS + Xcode 中编译签名（本机为 Windows，未编译） |
| **鸿蒙 HarmonyOS** | ArkTS Stage 工程 + ArkWeb 承载离线网页 | `XiaomanTodo-3.5.0-harmonyos-project.zip`（约 0.41 MB，完整 DevEco 工程） | ⚠️ 工程完整，需在 DevEco Studio 中编译签名（本机无 DevEco / 鸿蒙 SDK，未编译） |
| **Windows** | Electron 桌面版（与第三版同能力） | `XiaomanTodo-Setup-3.5.0.exe`、`XiaomanTodo-Portable-3.5.0.exe` | ✅ 成品包冒烟 7/7 通过（便签 / 桌宠 / 提醒 / 完成联动） |

![移动便签](screenshots/final/26-mobile-note.png)
![移动日历](screenshots/final/27-mobile-calendar.png)

![移动我的](screenshots/final/28-mobile-mine.png)
![移动新建抽屉](screenshots/final/29-mobile-sheet.png)

![移动提醒](screenshots/final/30-mobile-reminder.png)
![移动春节皮肤](screenshots/final/31-mobile-spring.png)

- **怎么用**：解压 `web.zip` 后双击 `index.html` 即可使用；或把 `platforms/web` 部署到任意 HTTPS 静态托管（GitHub Pages、对象存储等），在 iPhone Safari 分享 →「添加到主屏幕」、Android Chrome 菜单 →「安装应用」、鸿蒙华为浏览器菜单 →「添加到桌面」，即可全屏、离线运行。部署到 HTTPS 后还能开启系统通知。
- **手机端功能**：便签（快速输入 / 四档基础优先级 / 今天·明天·挑一天 / 完整新建抽屉）、自动升级与自动顺延、月历与按日详情、到点提醒卡片（完成 / 稍后 10 分钟 / 知道了）、四款皮肤、统计、JSON 导出与导入（兼容桌面版备份）、系统通知、PWA 离线缓存、刘海与底部手势条安全区、软键盘弹出时抽屉自动上移。
- **原生壳桥接**：Android 通过 `addJavascriptInterface` 提供导出分享（系统分享面板）与文件选择导入；iOS 用 `xiaoman://` 自定义协议从包内读取离线资源（保证 `localStorage` 来源稳定），`WKScriptMessageHandler` 调起系统文件选择器与分享；鸿蒙用 `Web` 组件加载 `rawfile/www` 并开启 DOM Storage。
- **不包含**：第四版之后桌面版才有的多清单、子项、周期任务、专注计时、模板、看板、统计中心等。移动版按第三版功能集实现。
- **验证**：`npm run test:web`（89 项，playwright-core + 本机 Edge，含离线刷新与响应式）；`node platforms/tests/projects.test.js`（87 项，工程清单 / JSON5 / 图标尺寸 / 同步副本一致性）；Android APK 经 `apksigner verify`、`zipalign -c 4`、`aapt2 dump badging` 校验；Windows 3.5.0 成品包冒烟 7/7。
- **重新构建**：改完 `platforms/web` 后运行 `npm run mobile:sync` 同步到 iOS 与鸿蒙工程；图标由 `npm run platform:icons` 生成；APK 用 `npm run android:apk` 直编（需 JDK 17 + Android SDK 34）。各平台详细步骤见 [platforms/README.md](platforms/README.md)。

## 数据与隐私

- 所有数据只保存在本机：`%APPDATA%\小满待办\xiaoman-data.json`（打包后为安装目录对应的用户数据目录；便携版同样写入当前用户的 AppData）。全平台版的数据保存在各自浏览器 / WebView 的 `localStorage`（键名 `xiaoman.mobile.v1`），各平台数据互不相通，换设备用导出 / 导入备份。
- 写入采用「临时文件 + 重命名」，数据文件损坏时会自动备份为 `*.corrupt-<时间戳>.bak` 并重新初始化。
- 不联网、不上传，不需要账号。

## 运行与开发

环境：Node.js 20+、npm；Windows 10/11 x64。

```bash
npm install          # 安装依赖（若 Electron 二进制下载缓慢，可设置 ELECTRON_MIRROR 后再执行 node node_modules/electron/install.js）
npm start            # 以开发模式启动桌面应用
npm test             # 共享逻辑单元测试（18 项：优先级升级、提醒计算、顺延、排序、日历、皮肤与桌宠动作方案）
npm run test:e2e     # 端到端走查（63 项断言：提醒队列、安静模式、皮肤、桌宠动作与自动轮换、持久化与重启）
npm run icons        # 重新生成桌面应用图标与托盘图标（需要 Python + Pillow）
npm run dist         # 打包 Windows 安装包（NSIS）与便携版，输出到 out/
npm run pack         # 只生成免安装目录，便于快速验证
npm run test:web     # 全平台版浏览器端到端走查（89 项断言，需要本机 Edge 或 Chrome）
npm run mobile:sync  # 把 platforms/web 同步到 iOS / 鸿蒙壳工程
npm run android:apk  # 直编 Android APK（需要 JDK 17 与 Android SDK 34）
npm run platform:icons  # 生成全平台 PNG 图标（web / Android / iOS / 鸿蒙）
```

> 提示：如果启动时出现 `TypeError: Cannot read properties of undefined (reading 'setPath')`，说明当前终端预设了 `ELECTRON_RUN_AS_NODE=1`（会让 Electron 以纯 Node 模式运行），清除该环境变量后再执行即可。

首次 `npm start` 会写入 6 条示例待办（含一条昨天未完成、今天自动顺延的待办），方便直接看到顺延、优先级升级和提醒的效果；之后以你的真实数据为准。

### 目录结构

```
main.js                 主进程：窗口管理、托盘、存储、提醒调度、IPC
preload.js              contextBridge 安全暴露的 window.xiaoman API
shared/logic.js         主进程与界面共用的纯逻辑（优先级、提醒时间、顺延、排序、日历）
src/renderer/           便签（note.*）、日历（calendar.*）、桌宠（pet.*）、桌宠动作设置（behaviors.*）与样式（base / note / calendar / pet / skins / behaviors）
platforms/              全平台版：web（PWA 源码）、android / ios / harmony（三个原生壳工程）、scripts（同步 / 图标 / 截图 / APK 直编）、tests、README.md
assets/                 应用图标、托盘图标（含皮肤换色版 tray-spring / tray-winter / tray-goat）
tests/logic.test.js     npm test 的单元测试（18 项）
scripts/e2e.js          npm run test:e2e 的端到端脚本
scripts/afterPack.js    打包后的裁剪钩子（移除用不到的 dxcompiler.dll / dxil.dll）
scripts/make_icons.py   桌面图标生成脚本
screenshots/final/      README 中使用的界面截图（01–25 桌面版，26–31 全平台版）
screenshots/e2e/        npm run test:e2e 运行时自动输出的过程截图
```

打包产物（`out-3.5.0/`，3.5.0 本次构建）：

| 文件 | 大小 | 说明 |
| --- | --- | --- |
| `XiaomanTodo-Setup-3.5.0.exe` | 约 83 MB | Windows NSIS 安装包（可选安装目录、创建桌面与开始菜单快捷方式） |
| `XiaomanTodo-Portable-3.5.0.exe` | 约 76.5 MB | Windows 便携版，单个可执行文件，双击即用 |
| `XiaomanTodo-3.5.0-android.apk` | 约 0.24 MB | Android 7.0+ 安装包（调试证书签名，v2/v3 签名已校验） |
| `XiaomanTodo-3.5.0-web.zip` | 约 0.19 MB | 全平台网页版（PWA），解压即用，也可部署到任意 HTTPS 静态托管 |
| `XiaomanTodo-3.5.0-ios-project.zip` | 约 0.36 MB | iOS / iPadOS 源码工程（XcodeGen 规范 + Swift + 本地网页资源） |
| `XiaomanTodo-3.5.0-harmonyos-project.zip` | 约 0.41 MB | 鸿蒙 Stage 源码工程（ArkTS + ArkWeb + rawfile 网页资源） |
| `win-unpacked/` | 约 256 MB | 免安装目录，可直接运行其中的 `小满待办.exe` |

### 体积优化说明

第二版相对第一版做了三项无损优化。Electron 应用自带整份 Chromium + Node 运行时（其中 `小满待办.exe` 本体约 201MB，是运行时主体；项目自身代码约 0.4MB），所以成品不可能像原生小工具那样只有几 MB：

- `compression: "maximum"`：安装包与便携版均使用最高级别 LZMA 压缩（打包耗时约 3～4 分钟）。
- `electronLanguages: ["zh-CN", "en-US"]`：只保留简体中文与英文语言包，去掉其余 53 个语言包（未压缩减少约 41MB）。
- `scripts/afterPack.js`：打包后移除 `dxcompiler.dll`、`dxil.dll`（26.5MB，仅供 WebGPU / D3D12 着色器编译）。本应用只用 DOM / SVG / CSS 动画与 WebAudio，移除后实测 GPU 合成、WebGL 状态不变，界面截图逐像素一致、无报错。
- ANGLE、SwiftShader、ffmpeg、ICU、Chromium 许可声明等均保留，保证渲染兼容与许可合规。

结果：安装包 97.5MB → 83.0MB，便携版 89.9MB → 76.5MB（约 −15%）。如果还需要更小（例如 10MB 以内），就得改用 Tauri + 系统 WebView2 重写界面外壳，而不是继续裁剪 Electron。

### 实现要点

- 所有业务规则集中在 `shared/logic.js`，主进程与三个界面共用同一套函数，保证优先级、顺延和提醒时间在任何地方口径一致。
- 主进程每秒 `tick` 一次：处理跨天广播、安静模式到点结束、扫描到期提醒（超过 10 分钟容错窗口的提醒不会突然补弹），每个提醒只触发一次。
- 界面通过 `state:changed` 广播保持同步；窗口关闭即隐藏，托盘常驻，单实例锁保证重复启动时唤起已有便签。
- 透明无边框窗口 + 桌面点击穿透（`setIgnoreMouseEvents` 配合 `forward`），桌宠只在可交互区域响应鼠标。
- 桌宠动作：纯 CSS 关键帧 + 原创 SVG 道具；走动 / 漫游由主进程 `pet:move-to` 逐帧 `setPosition` 平滑移动窗口（缓动、避开任务栏、检测用户拖动），渲染层只负责发目标与切换姿态；动作状态机与自动轮换在 `pet.js`，优先级为「到点提醒 > 安静模式 > 手动拖动 > 自动轮换」，行为方案由 `shared/logic.js` 规范化后存入 `settings.petBehaviors`。
- 可选渲染兼容开关：极端虚拟机 / 远程桌面环境下如遇渲染异常，可设置环境变量 `XIAOMAN_DISABLE_HW=1`（关闭硬件加速）或 `XIAOMAN_GPU_COMPAT=1` 启动。

## 版本号约定

- 当前为 **第 3.5 版 · v3.5.0**；`package.json` 的 `version`、Git tag、GitHub Release 三者保持一致。
- 大版本依次为「第四版」「第五版」……，对应 `v4.0.0`、`v5.0.0`……；`X.5.y` 为同一大版本周期内的小版本（功能增强、全平台适配或皮肤与修复），如本次的 `v3.5.0`。发布间隔与上传窗口按 `.workbuddy/release/schedule.json` 的约定执行，并在 `CHANGELOG.md` 记录变更。
- 安装包、APK 与工程压缩包作为对应 Release 的附件上传，不提交进源码仓库；`CHANGELOG.md` 记录每个版本的变更。

## 已知限制

- 桌面版仅在 Windows 10/11 x64 上构建与验证。全平台版中：Web / PWA 已在 Chromium 内核完整走查；Android APK 已编译签名但未在真机 / 模拟器启动；iOS 与鸿蒙工程完整但需在 macOS + Xcode / DevEco Studio 中编译签名（本机为 Windows，未编译、无预编译 IPA / HAP）；iOS / 鸿蒙 / Android 之外的平台未做真机测试。
- 全平台版与第三版功能集一致，不含多清单、子项、周期任务、专注计时、模板、看板、统计中心等后续版本能力；桌面版同样仅支持单次待办（周期任务等尚未合入当前版本线）。
- 提醒精度到分钟；应用未运行期间到点的提醒不会补发（重新打开时只有 10 分钟内到点的提醒会触发）。全平台版的提醒依赖页面或系统 WebView 处于运行状态，应用被系统完全关闭后不会补发；iOS 系统通知需先添加到主屏幕且系统 16.4+。
- 暂时没有云同步与多设备协作：桌面数据保存在本机，全平台版数据保存在各自浏览器 / WebView 的本地存储，换设备请用导出 / 导入备份。
- 提示音效没有做界面开关，默认开启，可在数据文件里把 `settings.sound` 设为 `false`。
- 桌宠动作为内置的 6 种，暂不支持导入自定义动作素材；动作方案最多 12 个环节，时长范围 2～30 秒。
- Android APK 使用调试证书，不能直接上架应用商店；上架 Google Play 需自备 release 签名并打 AAB；iOS 上架需 Apple Developer 账号；鸿蒙需在 DevEco Studio 里配置华为签名。
