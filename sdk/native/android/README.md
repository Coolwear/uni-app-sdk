# Android 原生插件构建

`Coolwear-Ble.aar` 提供经典 uni-app 模块 `com.coolwear.uni.CoolwearBleModule`。`coolwear-k6.aar` 来自供应方 `androidSDK-main.zip` 内的 `app/libs/coolwear_bluesdk-release.aar`，AAR 清单的版本为 1.4.3（13）。交付时保留供应方 AAR 的全部字节。桥接库的最低系统版本为 Android 8.0（API 26）。

在仓库根目录运行以下命令。需要 Python 3、JDK 9 或更高版本、Android SDK Platform 36、与基座匹配的 DCloud `uniapp-v8-release.aar` 和 `com.alibaba:fastjson:1.2.83`。通过 `ANDROID_HOME` 或 `--sdk` 指定 Android SDK，通过 `JAVA_HOME` 或 `--javac` 选择编译器。

```sh
python sdk/native/android/build_android.py --vendor-zip "原生SDK/androidSDK-main.zip" --uni /path/to/uniapp-v8-release.aar --fastjson /path/to/fastjson-1.2.83.jar --check
```

脚本从原包提取指定 AAR，并验证 SHA-256 为 `242d4f677860c304ddd5461abfab5e3e16442942464e9fbd3f7caae70866d998`。省略 `--vendor-zip` 会验证并复用已交付的同一 AAR。`--uni` 也可传该 DCloud AAR 内的 `classes.jar`。生成的两个库位于 `sdk/native/plugins/Coolwear-Ble/android/`。随后运行 `python sdk/install-plugin.py` 更新宿主插件并重新制作 Android 基座。

`--check` 使用仓库内的 JVM 测试，在写入发行目录前验证新库连接状态的映射、广播字段识别和握手数据。蓝牙扫描、GATT 通知、权限和后台重连仍需使用安装了自定义基座的手机及目标设备验证。

离线宿主需要 DCloud 配套的 uni-app 和 fastjson 运行时，以及插件清单声明的 AndroidX Core、Gson。AndroidX Core 引入其 collection 依赖。若宿主配置了 `android:allowBackup="false"`，须处理与供应方清单中 `true` 的合并冲突。蓝牙首开只请求扫描、连接所需权限。通知转发和来电提醒各自保留独立的用户授权和开关。

## 与供应方接口的对应关系

| uni-app 接口 | Android 1.4.3 的处理 |
| --- | --- |
| 连接、断开、重连与解绑 | 供应方连接状态 0、1、2 依次表示断开、已连接、连接中。桥接对应返回 6、4、3，打开扫描时沿用 1、2 的扫描状态。业务在收到匹配的 `s2f_ConnectBle` 后开始收数。广播缺少产品编号或设备类型时这些字段可以缺省 |
| `f2s_OpenStress`、`f2s_OpenHRV` | 分别调用 `sendStressSwitch`、`sendHRVSwitch`。`s2f_HrvStressData.resultData` 中的 `metric` 分别为 `stress`、`hrv`。这两类数据的实时、历史回调用相同的事件且不携带来源，`type` 取 0 表示来源未知 |
| `f2s_AutoMonitor` | `sendHeartAutoSwitch` 的三个参数按心率开关、血氧开关、分钟间隔传入 |
| `s2f_FunctionControlItems` | 本版读取手势、HRV、温度三项能力标志。通知、触屏、来电、左右手四项标志原库未提供，事件中省略 |
| 闹钟与用药 | 原库的简单闹钟接口无法表达扩展闹钟的编号、动作、标签、提醒设置，也没有用药提醒协议。`f2s_req_alarm_data`、`f2s_add_alarm`、`f2s_alarm_setting`、`f2s_alarm_command`、`f2s_Set_Drug_Alarm` 返回 `UNSUPPORTED_METHOD`。相应的 `s2f_AlarmData`、`s2f_AlarmReminderData`、`s2f_AlarmSettingData`、`s2f_DrugReminder` 无上报。饮水、久坐仍通过各自的原生指令读写 |
