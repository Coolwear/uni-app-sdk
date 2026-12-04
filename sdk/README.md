# Coolwear uni-app SDK

3.0.0 封装了 Android 的 Coolwear AAR 与 iOS 的 BluetoothLibrary.framework，适用于使用我司兼容固件的戒指。将整个 `sdk/` 复制到经典 uni-app 工程，与 `manifest.json` 放在同一级。首次对接可按[App 接入与联调指南](docs/app-integration.md)完成真机配置，再按[API 参考](docs/api-reference.md)选择业务接口。

## 安装原生插件

1. 在项目根目录运行 `python sdk/install-plugin.py`（macOS 或 Linux 可用 `python3`）。脚本将随包的 `sdk/native/plugins/Coolwear-Ble/` 安装到项目的 `nativeplugins/Coolwear-Ble/`。也可以把发行包中的完整插件目录原样复制到该位置。iOS 必须同时保留桥接静态库和整个厂商 Framework。
2. 在 HBuilderX 的 `manifest.json → App 原生插件配置 → 选择本地插件` 勾选 `Coolwear-Ble`，制作自定义基座，用真机运行。打正式包时也勾选该插件。Android 最低 API 26，iOS 最低 13.0，iOS 需填写 `NSBluetoothAlwaysUsageDescription`。 [DCloud 本地插件说明](https://nativesupport.dcloud.net.cn/NativePlugin/use/use_local_plugin.html)

升级时用新发行包更新 `sdk/`，再运行安装脚本。更新单个平台时，宿主已安装的另一端插件会保留。替换下来的旧版本位于 `sdk/.plugin-backups/`。

## 按命令调用

文件名与 Flutter 桥的命令和事件名完全一致，均可使用默认导入。下面的函数在用户点击扫描后注册设备监听并申请蓝牙权限，返回的函数供页面退出时结束扫描和订阅。

```js
import openBle from '@/sdk/coolwear/sender/f2s_OpenBle.js'
import scanBle from '@/sdk/coolwear/sender/f2s_ScanBle.js'
import stopScanBle from '@/sdk/coolwear/sender/f2s_StopScanBle.js'
import onScanBle from '@/sdk/coolwear/receiver/s2f_ScanBle.js'

export async function startDiscovery(showDevice) {
  const off = onScanBle(showDevice)
  try {
    await openBle()
    await scanBle()
  } catch (error) {
    off()
    throw error
  }
  return async () => {
    off()
    await stopScanBle()
  }
}
```

已有页面可以继续从 `@/sdk/coolwear/index.js` 导入 `bridgeChannel`、`invokeMethod`、`on` 或 `coolwear`。这些入口和单文件共享同一蓝牙会话。每个事件订阅都返回取消函数。收到 `s2f_ConnectBle` 后即可发送设备业务命令。

## 二次开发

| 位置 | 用途 |
| --- | --- |
| `coolwear/sender/f2s_*.js` | 一条命令一个文件，按原生命令名查找。命令注册表为 `sender/commands.js`。 |
| `coolwear/receiver/s2f_*.js` | 一个上报事件一个文件，按事件名查找。订阅注册表为 `receiver/subscriptions.js`。 |
| `coolwear/common/` | 蓝牙会话、原生插件加载、参数校验、权限与错误。 |
| `native/plugins/Coolwear-Ble/` | 当前发行平台的原生二进制和 HBuilderX 插件描述。 |

每个命令文件和事件文件都带有 TypeScript 声明。添加新命令或事件时，在对应目录新增同名模块和声明，登记到注册表，并在 `coolwear/index.d.ts` 中补上参数或数据类型。完整字段与平台差异见[命令与事件表](docs/commands.md)。
