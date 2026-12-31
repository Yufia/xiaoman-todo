import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    // 应用启动时无需额外初始化，界面全部由 ArkWeb 加载 rawfile/www 完成
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        return;
      }
      windowStage.getMainWindow((winErr, win) => {
        if (winErr || !win) {
          return;
        }
        win.setWindowSystemBarProperties({
          statusBarColor: '#FBF6EA',
          navigationBarColor: '#FFFEFA',
          statusBarContentColor: '#26332E',
          navigationBarContentColor: '#26332E'
        }).catch(() => {});
      });
    });
  }
}
