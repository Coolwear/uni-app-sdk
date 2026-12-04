# iOS 原生插件构建

`CWUniBleModule` 遵循 DCloud 的 `WXModuleProtocol`，通过 `WX_EXPORT_METHOD` 导出 `execute`、`subscribe`、`unsubscribe` 三个异步方法。底层扫描、连接、命令发送、应答以及 OTA 传输使用 `BluetoothLibrary.framework` 中的 `CEProductK6`。`CWCommands.m` 将 JS 参数转为厂商命令，`CWEvents.m` 将原生数据通知转为 JS 事件。

## 构建 arm64 真机库

在 macOS 安装含 iPhoneOS SDK 的 Xcode，解压与项目 HBuilderX 版本对应的 DCloud iOS 离线 SDK。从包含 `sdk/` 的目录运行以下命令，参数为能找到 `WXModuleProtocol.h` 的离线 SDK 根目录。

```sh
bash sdk/native/ios/build.sh "/path/to/DCloud-iOS-SDK"
```

脚本检查随包的厂商二进制摘要，然后使用 Xcode 编译三个 Objective-C 实现、检查 arm64 架构和导出的 uni 模块类。成功后，插件目录 `sdk/native/plugins/Coolwear-Ble/ios/` 包含以下两项。

| 文件 | 宿主集成方式 |
| --- | --- |
| `libCoolwearBle.a` | 静态链接，使用 `-ObjC` 载入 `CWUniBleModule`。 |
| `BluetoothLibrary.framework` | 动态链接。在最终 App 的 `Frameworks/` 嵌入并随 App 签名。该库的加载路径为 `@rpath/BluetoothLibrary.framework/BluetoothLibrary`。 |

最低 iOS 13，架构 arm64（真机）。宿主须在 Info.plist 填写 `NSBluetoothAlwaysUsageDescription`。构建自定义基座或发布包时选择包含上述两项的本地插件 `Coolwear-Ble`。插件配置中的 `frameworks` 与 `embedFrameworks` 均需列出 `BluetoothLibrary.framework`。[DCloud 原生插件包配置](https://nativesupport.dcloud.net.cn/NativePlugin/course/package.html)

可用以下命令复核原生构建结果。

```sh
cd sdk/native/plugins/Coolwear-Ble/ios
xcrun lipo -info libCoolwearBle.a
xcrun nm -gU libCoolwearBle.a | grep -F '_OBJC_CLASS_$_CWUniBleModule'
xcrun otool -L BluetoothLibrary.framework/BluetoothLibrary
```

在 SDK 源码仓库根目录，可用 macOS 自带的 Foundation 运行睡眠事件回归。测试直接向 `CWPublishData` 传入厂商格式的睡眠分组，检查连续分组、同批多段睡眠和同秒切换阶段。

```sh
xcrun --sdk macosx clang -fobjc-arc -fblocks -framework Foundation \
  -F sdk/native/plugins/Coolwear-Ble/ios sdk/native/ios/CWEvents.m \
  tests/ios_sleep_events.m -o "${TMPDIR:-/tmp}/cw-sleep-events"
"${TMPDIR:-/tmp}/cw-sleep-events"
```

## 厂商库版本

本次集成采用厂家交付的 `iosSdk-main.zip` 中的 `sdk/sdk.zip → sdk/BluetoothLibrary.framework`。其 Info.plist 声明版本 1.0、内部版本 1、平台 iphoneos，二进制 SHA-256 为 `997abb68914fa294b9bb8c3e1da625de992c2e8ea15e13acdd9aa822e7584d94`。外层包的 `sdkdemo/Lib/` 含另一个版本，替换框架时必须重新核对头文件、Objective-C 类和实际打包的二进制。

## 当前 iOS 命令与事件

- 扫描结果返回 `uuidString`、`deviceName`、`deviceRssi` 和可取得的 `deviceMac`。连接使用扫描所得 `uuidString`。本版厂商扫描接口未提供产品客户号和类型，业务可在 `s2f_ConnectBle` 返回后读取设备上报的 `deviceId` 和版本。设备类型未知时为 −1。
- 握手同步配对状态和时间，并先关闭历史上报。设备上报身份信息后发出 `s2f_ConnectBle`，此时可以发起业务命令并打开数据上报。手动断开会暂停自动重连；解绑会清理厂商库保存的绑定。
- 设备可上报电量、步数、睡眠、心率、血氧、HRV、温度以及支持的设置状态。`f2s_OpenHRV` 调用 `CE_SyncRRIHRVCmd`，通过 `s2f_HrvStressData.resultData` 返回带 `metric: 'hrv'` 的样本。`value` 为 RMSSD，单位毫秒。设备返回的 `meanRR, sdnn, rmssd, pnn50, meanHR, validCount, rejectedCount, quality, flags` 保存在同一条样本中。`f2s_OpenStress` 沿用厂商 `CE_SyncHRVCmd`，旧协议的 `heartNum` 随型号表示不同指标，样本带 `metric: 'device'`。两种事件都只上报收到的设备读数。
- OTA 使用本地固件、旧版本和新版本。等待 `s2f_OtaProgress` 终态，设备重启后再核对版本。
- 本版厂商库提供旧版基本闹钟。新版闹钟需要按编号编辑、重复提醒和手势设置，当前 iOS 桥对 `f2s_add_alarm`、`f2s_req_alarm_data`、`f2s_alarm_setting`、`f2s_alarm_command` 以及用药提醒 `f2s_Set_Drug_Alarm` 返回 `UNSUPPORTED_METHOD`。相应的闹钟回读、闹钟提醒和用药提醒事件在本版 iOS 插件中没有数据源。久坐和饮水提醒可单独设置、接收上报。
- 其他 iOS 不支持的命令为 `f2s_OpenBp` 和 Android 专用的 `f2s_check_call_permissions`、`f2s_isNotificationListenerEnabled`、`f2s_openNotificationListenerSettings`。

## 3.0.0 交付库的构建记录

本版在 Windows 使用 LLVM Clang 15 以 `arm64-apple-ios13.0` 为目标编译三个桥接实现，并用 `llvm-ar --format=darwin` 归档。编译时使用 Theos iPhoneOS 16.5 SDK 的公开头文件和 DCloud H5P.iOS 提交 `44df5c7ec6f852f236bedd3c1c03d7966d5e0d64` 的 Weex 头文件；编译工具和系统 SDK 不进入客户包。[iPhoneOS SDK 版本](https://github.com/theos/sdks/releases/tag/master-146e41f) · [DCloud 官方模块头文件](https://github.com/dcloudio/H5P.iOS/blob/44df5c7ec6f852f236bedd3c1c03d7966d5e0d64/SDK/inc/weexHeader/WXModuleProtocol.h)

已用 Mach-O 链接器强制载入桥接归档，核对三项异步导出、arm64 真机目标及对 `@rpath/BluetoothLibrary.framework/BluetoothLibrary` 的链接。客户 App 的签名安装、首次授权、蓝牙握手和 OTA 需在 iPhone 上联调。macOS 可用上文的 Xcode 脚本从相同中间层源码重建。
