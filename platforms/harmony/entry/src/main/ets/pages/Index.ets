import { webview } from '@kit.ArkWeb';

/**
 * 小满待办 3.5.0 · 鸿蒙壳
 * 用 ArkWeb 加载打包在 rawfile/www 里的离线应用；数据保存在 Web 组件的本地存储中。
 */
@Entry
@Component
struct Index {
  controller: webview.WebviewController = new webview.WebviewController();

  build() {
    Column() {
      Web({ src: $rawfile('www/index.html'), controller: this.controller })
        .domStorageAccess(true)
        .fileAccess(true)
        .javaScriptAccess(true)
        .databaseAccess(true)
        .mixedMode(MixedMode.All)
        .cacheMode(CacheMode.Default)
        .width('100%')
        .height('100%')
        .backgroundColor('#FBF6EA')
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#FBF6EA')
  }
}
