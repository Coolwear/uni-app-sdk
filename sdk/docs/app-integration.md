# 接入 App 与真机联调

本文以 HBuilderX 创建的经典 uni-app Vue 3 工程为例，目标是用客户自己的 App 扫描一枚戒指、完成握手，并收到第一条设备数据。需要一台支持 BLE 的手机和一枚与 SDK 兼容的 Coolwear 设备。

## 1. 安装到客户工程

1. 在 HBuilderX 创建经典 uni-app 项目，或打开已有项目。以下操作以包含 `manifest.json` 的目录为工程根目录。
2. 从交付包复制整个 `sdk/` 到工程根目录。在此目录运行 `python sdk/install-plugin.py`（macOS 可用 `python3`）。安装器会将当前版本已有二进制的平台安装到 `nativeplugins/Coolwear-Ble/`。使用示例工程 ZIP 时，解压后即可检查预装插件。如果直接使用 Git 仓库里的示例，仍需先运行安装器。
3. 打开 `manifest.json` 的可视化配置，填写本项目的 DCloud AppID，在「App 原生插件配置 → 选择本地插件」中勾选 `Coolwear-Ble` 并保存。Android 包名、iOS Bundle ID 和签名资料使用客户自己的应用配置。[DCloud 本地插件配置](https://nativesupport.dcloud.net.cn/NativePlugin/use/use_local_plugin.html)
4. 从业务代码导入 `@/sdk/coolwear/index.js`。使用自有页面时无需复制示例的页面路由。想先体验示例，可在完整工程中从「我的蓝牙设备」依次进入「附近设备」和「设备调试」。

安装后，Android 工程中的关键文件如下。业务代码从 `sdk/` 导入，HBuilderX 从 `nativeplugins/` 收集原生模块。

```text
客户工程/
├── manifest.json
├── sdk/
│   ├── coolwear/index.js
│   └── install-plugin.py
└── nativeplugins/Coolwear-Ble/
    ├── package.json
    └── android/
        ├── Coolwear-Ble.aar
        └── coolwear-k6.aar
```

升级时用同一发行版本的 `sdk/` 更新代码，再运行安装器、重新制作并安装基座。安装器会保留宿主之前安装的另一平台，并在发生替换时把旧插件备份到 `sdk/.plugin-backups/`。

## 2. 配置目标平台

| 项目 | Android | iOS |
| --- | --- | --- |
| 当前交付 | 含 uni-app 桥接库 `Coolwear-Ble.aar` 和设备协议库 `coolwear-k6.aar` | iOS 包同时提供 uni 桥接库 `libCoolwearBle.a` 以及 `BluetoothLibrary.framework`（设备原生 SDK） |
| 最低系统 | Android 8.0（API 26） | iOS 13.0，arm64 真机 |
| 插件依赖 | 插件清单声明 `androidx.core:core:1.10.0`、`com.google.code.gson:gson:2.8.5`，打包时需能解析这两项依赖 | HBuilderX 根据插件描述链接并嵌入 `BluetoothLibrary.framework`。离线 Xcode 工程把桥接库加入 Link Binary With Libraries，将设备库设为 **Embed & Sign**，并在 Other Linker Flags 添加 `-ObjC` |
| 安装后核对 | 两个 AAR 均位于已安装插件的 `android/` 目录 | 已安装插件的 `ios/` 同时包含 `libCoolwearBle.a` 和完整的 `BluetoothLibrary.framework/`，已安装插件的 `package.json` 包含 iOS 模块 `CWUniBleModule` |

在 `manifest.json` 中把以下发行配置合入现有的 `app-plus.distribute`。已有工程保留自己的包名、签名及其他设置。iOS 蓝牙用途说明会显示给用户，请按实际功能填写。

```json
{
  "android": { "minSdkVersion": 26 },
  "ios": {
    "deploymentTarget": "13.0",
    "privacyDescription": {
      "NSBluetoothAlwaysUsageDescription": "用于连接您的智能戒指，读取活动和睡眠记录。"
    }
  }
}
```

离线 Xcode 宿主还需在 Info.plist 的 `dcloud_uniplugins` 中以模块名 `Coolwear-Ble` 注册 `CWUniBleModule`。HBuilderX 自定义基座从插件描述读取注册项。[DCloud 离线插件接入](https://nativesupport.dcloud.net.cn/NativePlugin/offline_package/ios.html)

从 Android 示例增加 iOS 时，先安装包含 iOS 静态库及插件描述的同版本发行包，再在 HBuilderX 重新选择本地插件，检查 manifest 中该插件的目标平台包含 iOS。

在 HBuilderX 制作包含该本地插件的**自定义调试基座**，选择对应手机和自定义基座运行。更新原生库、插件配置或权限声明后需要重新制作并安装。发布时用相同插件配置重新打正式包。浏览器、小程序和 HBuilderX 标准基座均无法加载本插件。[DCloud App 真机运行说明](https://uniapp.dcloud.net.cn/tutorial/run/run-app.html)

## 3. 首次授权与扫描

用户同意应用的隐私说明并点击「扫描」后，再打开 BLE 会话。Android 在 `f2s_OpenBle` 中请求运行时授权。Android 12 及以上请求 `BLUETOOTH_SCAN`、`BLUETOOTH_CONNECT`（附近设备）。Android 8 至 11 请求 `ACCESS_FINE_LOCATION`。iOS 首次使用时由 CoreBluetooth 根据系统授权状态提示。Android 通知访问权和来电权限只供相应提醒功能使用，扫描流程无需请求。

先订阅 `s2f_ScanBle` 和 `s2f_ScanEnd`，再依次等待 `f2s_OpenBle`、`f2s_ScanBle`。Android 打开空闲会话时可能立即上报第一条扫描结果，iOS 需要显式开始扫描。列表按 `uuidString || deviceMac` 去重，用户选定设备后先执行 `f2s_StopScanBle`。

## 4. 连接、收数与离页

| 时机 | 客户 App 的处理 |
| --- | --- |
| 用户选择戒指 | 先订阅 `s2f_ConnectBle` 和 `s2f_ConnectState`。调用 `f2s_ConnectBle` 并传入 `{ mac, devName, deviceType, customerId }`。Android 的 `mac` 用扫描对象的 `deviceMac`，iOS 用 `uuidString`。可选参数只填当前扫描结果已有的值。iOS 扫描主要提供名称、UUID、RSSI，产品编号要等连接握手后读取。`deviceId` 是产品编号，同款戒指可相同 |
| 命令返回 | 连接请求已被受理。等 `s2f_ConnectBle` 上报的地址与所选设备一致，再保存设备信息、显示固件版本、启用业务按钮 |
| 验证第一条数据 | 注册 `s2f_HeartRateData`，戴好戒指，发送 `f2s_OpenHeartRate({ open: 1 })`。在事件的 `resultData` 中逐条读取 `startTime`、`value`。结束时发送 `{ open: 0 }` |
| 同步历史 | 在应用级服务注册各数据事件并打开存储，再调用 `f2s_SetDataSwitch({ open: 1 })`。每次重新握手都需按业务需要重新开启。设备记录由原生库确认，应用应处理整批记录并按用户、设备、数据类型及记录时间去重 |
| 切换页面 | 离开扫描页面时结束本次扫描，取消仍在进行的连接尝试。页面卸载时调用每次 `on(...)` 返回的取消函数。需要跨页面同步的连接与持久化订阅交给应用级服务持有 |
| 断开与重连 | `f2s_DisConnectBle({ mac })` 断开并保留绑定。重连时先打开会话，再用已保存的同平台地址和名称调用 `f2s_ReconnectBle({ mac, name })`，重新等待就绪事件。用户主动解绑时，连接目标戒指并等待就绪，调用 `f2s_UnbindBle`，成功后清理本机保存记录。整个 App 停用蓝牙功能时调用 `f2s_CloseBle` |

命令可通过统一入口调用，例如 `await invokeMethod('f2s_OpenHeartRate', { open: 1 })`。示例工程的 `pages/index/scan.vue` 演示了授权弹窗期间离页的处理，`pages/index/demo.js` 演示了按地址匹配就绪事件、连接超时和取消操作，`pages/index/connect.vue` 可用于验证第一条样本。[命令、事件与参数表](commands.md)

## 5. 按现象排查

| 现象 | 核对方法 |
| --- | --- |
| 首次调用报 `PLUGIN_UNAVAILABLE` | 核对根目录的 `nativeplugins/Coolwear-Ble/package.json` 和目标平台二进制。检查 manifest 中已勾选本地插件，手机运行的是刚制作的自定义基座 |
| `PERMISSION_DENIED` | 核对系统设置中的本 App 权限。Android 可检查错误的 `deniedAlways`，引导用户在设置中恢复附近设备或定位权限后重试。iOS 核对蓝牙授权及用途说明 |
| `BLUETOOTH_UNAVAILABLE` 或 `BLE_NOT_READY` | 打开手机系统蓝牙，返回前台后重新打开会话。记录手机系统版本和授权结果 |
| 能扫描，无就绪事件 | 核对所选设备的连接地址、是否仍在广播，记录 `s2f_ConnectState` 的状态和可选的 `code`、`message`。iOS 报 `DEVICE_NOT_FOUND` 时重新扫描，使用本机最新扫描到的 UUID |
| 已连接，命令报 `DEVICE_NOT_CONNECTED` 或页面无数据 | 检查是否已经收到该设备的 `s2f_ConnectBle`。历史数据须在本次连接打开上报开关，手动测量须监听对应事件。页面来回切换后重复收数时，核对旧页面的取消订阅是否执行 |
| iOS 启动时系统提示 `Library not loaded: @rpath/BluetoothLibrary.framework/BluetoothLibrary` | 检查最终 App 的 `Frameworks/BluetoothLibrary.framework` 及签名。离线工程设置 Embed & Sign，HBuilderX 工程重新安装同版本完整插件并制作基座 |
| Android 打包报缺类或清单冲突 | 核对两个 AAR 是否齐全，查看失败日志中的 AndroidX、Gson 依赖解析信息；离线宿主还需使用 DCloud 配套的 fastjson。离线宿主若与设备库的 `android:allowBackup` 冲突，按宿主取值在 `<application>` 配置 `tools:replace="android:allowBackup"`，并声明 `xmlns:tools="http://schemas.android.com/tools"` |

反馈问题时，提供 SDK 和基座版本、手机型号与系统、戒指型号与固件，并附从「打开蓝牙」到故障时刻的命令名、事件顺序、错误码及消息。设备地址可脱敏，保留能区分本次连接目标的信息。
