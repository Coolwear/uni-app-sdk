# Coolwear 蓝牙 SDK（uni-app）

本仓库供使用我司戒指固件的 App 开发团队接入蓝牙设备。SDK 面向经典 uni-app 的 App-Plus 工程，提供 JavaScript 接口、TypeScript 声明和 HBuilderX 本地原生插件。设备可用的测量、提醒和手势功能取决于具体型号与固件版本。

| 平台 | 本版交付与运行条件 |
| --- | --- |
| Android 8.0 起（API 26） | 插件由 uni 桥接 AAR 和 Coolwear Android 原生 SDK 1.4.3 组成。 |
| iOS 13.0 起（arm64 真机） | iOS 插件由 uni 桥接静态库 `libCoolwearBle.a` 和设备库 `BluetoothLibrary.framework` 组成，宿主需嵌入并签名该 Framework。 |

客户只需导入 `@/sdk/coolwear/index.js`。JS 通过 `uni.requireNativePlugin('Coolwear-Ble')` 调用中间层的 `execute`，经 `subscribe` 接收原生库上报。扫描、连接、协议解析和 OTA 由对应平台的原生库执行。

**从 2.1.0 升级**：3.0.0 改为封装本次提供的两份原生 SDK。HRV 与压力使用不同命令。新版闹钟的四个命令和用药提醒在两个平台均返回 `UNSUPPORTED_METHOD`，请按当前平台能力显示入口。完整方法名、事件和变化见 [API 参考](sdk/docs/api-reference.md)。

## 先在手机上跑通示例

1. 用 HBuilderX 打开含本文件和 `manifest.json` 的目录，填写自己的 DCloud AppID。
2. 从仓库运行示例时，在根目录执行 `python sdk/install-plugin.py`，然后在 `manifest.json → App 原生插件配置 → 选择本地插件` 勾选 `Coolwear-Ble`。示例工程 ZIP 已预装本地插件，可直接勾选。
3. 为目标平台制作并安装包含插件的自定义基座，在 HBuilderX 选择该基座运行到手机。
4. 进入扫描页并允许蓝牙权限，选择目标设备。进入设备调试页后核对设备版本，开启心率测量，等候数据上报。首次联调可直接对照[扫描页](pages/index/scan.vue)和[设备调试页](pages/index/connect.vue)。

## 接入自己的 App

把整个 `sdk/` 复制到客户工程，与 `manifest.json` 同级。在客户工程根目录执行 `python sdk/install-plugin.py`，选中本地插件并重新制作基座。JS 导入入口为 `@/sdk/coolwear/index.js`。升级时应同步更新 JS 和插件并重新打包。H5、微信小程序和标准调试基座无法加载这个 App 原生插件。

| 开发时要做什么 | 对应文档 |
| --- | --- |
| 配置 Android/iOS、申请权限、处理连接生命周期及定位真机问题 | [App 接入与联调指南](sdk/docs/app-integration.md) |
| 选择调用入口、查阅业务 API、订阅事件和处理平台差异 | [API 参考](sdk/docs/api-reference.md) |
| 按完整命令名查参数和字段，核对 OTA 进度及结束条件 | [命令与事件速查](sdk/docs/commands.md) |
| 单独复制 SDK、安装或升级本地插件 | [SDK 安装说明](sdk/README.md) |

## 生成平台交付包

以下命令供维护者在 Git 仓库根目录使用（Python 3.9+）。安装和打包脚本仅使用 Python 标准库。

```sh
python scripts/package-plugin.py --platform android --sdk-only
python scripts/package-plugin.py --platform android
```

第一条命令生成 `dist/Coolwear-Ble-3.0.0-android-sdk.zip`，供已有 App 复制 `sdk/`。第二条生成 `dist/Coolwear-Ble-3.0.0-android.zip`，可直接解压为示例工程。打包时会校验原生库入口类和 ZIP 内容，并打印 SHA-256，供交接时核对。

构建 iOS 交付包时，打包器同时读取并校验桥接静态库和原生动态 Framework。在同一个仓库根目录运行以下两条命令。

```sh
python scripts/package-plugin.py --platform ios --sdk-only
python scripts/package-plugin.py --platform ios
```

两条命令分别生成 `dist/Coolwear-Ble-3.0.0-ios-sdk.zip` 和 `dist/Coolwear-Ble-3.0.0-ios.zip`。示例 ZIP 中的本地插件已注册为 iOS，制作基座时使用客户自己的 DCloud AppID、Bundle ID 和签名配置。

### 维护原生桥

`原生SDK/` 保存本版的两个厂商输入。Android 使用 `androidSDK-main.zip` 中的 `app/libs/coolwear_bluesdk-release.aar`。iOS 使用 `iosSdk-main.zip` 的 `sdk/sdk.zip` 内发布的 Framework。客户安装时，两份输入所需的运行库已随对应平台包提供。

Android 桥源码与构建脚本位于 `sdk/native/android/`，iOS 桥源码与 Mac 重建脚本位于 `sdk/native/ios/`。两端都注册为 `Coolwear-Ble`，客户可以共用 JS 页面。打包器也可用 `--platform all --sdk-only` 生成同时携带两端插件的单目录 SDK。

维护者可用 `npm test` 检查 JS 调用和事件，用 `python -B tests/test_sdk_delivery.py` 检查实际归档、安装和升级流程。
