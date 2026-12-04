# 蓝牙方法与设备事件

应用使用 `invokeMethod(method, params?)` 调用原生方法，使用 `on(event, callback)` 接收原生事件。方法名、事件名和参数字段区分大小写。调用失败时 Promise 会拒绝，错误对象包含 `code`、`message`。业务写入的 Promise 完成表示原生方法已返回，测量结果、设备信息和传输进度各自通过事件交付。 [TypeScript 声明](../coolwear/index.d.ts)

```js
import { invokeMethod, on } from '@/sdk/coolwear/index.js'

const offHeart = on('s2f_HeartRateData', ({ resultData }) => {
  for (const sample of resultData) console.log(sample.startTime, sample.value)
})
const offReady = on('s2f_ConnectBle', device => {
  console.log(device.deviceName, device.deviceVersion)
  invokeMethod('f2s_SetDataSwitch', { open: 1 }).catch(console.error)
})
const offScan = on('s2f_ScanBle', device => console.log(device.deviceName, device.uuidString || device.deviceMac))
await invokeMethod('f2s_OpenBle')
await invokeMethod('f2s_ScanBle')
// 页面或业务服务退出时调用 offScan()、offHeart()、offReady()。
```

## 扫描、连接与绑定

| 方法 | 参数和结果 |
| --- | --- |
| `f2s_OpenBle` | 无参。加载插件、申请所需蓝牙权限并打开 BLE 会话。在客户同意隐私政策后调用。Android 打开后会开始扫描，iOS 需显式启动扫描。请先注册扫描监听，再顺序调用打开和扫描。 |
| `f2s_CloseBle` | 无参。关闭本 App 的 BLE 会话。 |
| `f2s_ScanBle` / `f2s_StopScanBle` | 无参。接收 `s2f_ScanBle` 逐条发现设备，`s2f_ScanEnd` 通知扫描结束。 |
| `f2s_ConnectBle` | `{ mac, devName?, deviceType?, customerId? }`。Android 的 `mac` 取扫描对象 `deviceMac`，iOS 取 `uuidString`。设备名取扫描结果。Android 广播解析出 `deviceType`、`deviceId` 时可一并传入。iOS 扫描只需用 UUID 连接，握手后从就绪事件读取产品号。 |
| `f2s_ReconnectBle` | `{ mac, name }`。使用上次保存的同平台地址与名称。 |
| `f2s_DisConnectBle` | `{ mac }`。断开当前连接，保留绑定。 |
| `f2s_UnbindBle` | 无参。Android 等待设备的解绑响应并清理本地绑定。iOS 调用原生库 `releaseBind`，返回 `true` 表示本机已处理解绑请求。应用可在调用完成后清理本机保存的设备记录。 |
| `f2s_ConnectState` | 无参，返回数字。0 空闲、1 扫描中、2 扫描结束、3 连接中、4 已连接、5 断开中、6 已断开。 |
| `f2s_CreateBond` | 无参。Android 发起系统配对，用户可能看到配对提示。iOS 向设备发送启用配对状态。 |

在开始连接前注册 `s2f_ConnectBle`。收到与所选地址匹配的就绪事件后保存设备、发起业务命令。在 `s2f_ConnectState` 报告断开时清理本次连接的数据显示。`deviceId` 表示产品客户号，同款设备可能相同。

## 测量、设备控制与用户资料

| 方法 | 参数和行为 |
| --- | --- |
| `f2s_SetDataSwitch` | `{ open: 1 }` 开启数据上报，`{ open: 0 }` 暂停。每次握手先关闭历史上报。准备好持久化监听后再开启。原生库负责历史记录的设备确认。 |
| `f2s_OpenHeartRate` / `f2s_OpenO2` / `f2s_OpenStress` | `{ open: 1 或 0 }`。心率和血氧通过各自的事件上报。`f2s_OpenStress` 的数据通过 `s2f_HrvStressData` 上报，Android 的 `metric` 为 `stress`，iOS 的 `metric` 为 `device`，含义由设备型号定义。 |
| `f2s_AutoMonitor` | `{ autoHrOpen, autoSpo2Open, timeInterval }`。两个开关为布尔值，间隔为分钟整数，例如 5、10、15。 |
| `f2s_mbi` | `{ sex, age, height, weight, userId }`。性别 0 男、1 女，年龄 0–255 岁，身高 1–255 厘米，体重 1–255 千克。用户 ID 为 32 位无符号整数。 |
| `f2s_FindDevice` | `{ open: 1 或 0 }`。开始或停止查找设备。 |
| `f2s_GestureControl` | `{ controlType }`。两端通用类型值为 0–5，效果取决于设备支持的手势。 |
| `f2s_take_photo` | `{ isOpen: true 或 false }`。控制拍照模式，监听 `s2f_TakePhoto` 获取拍摄触发。 |
| `f2s_app_sport_cmd` | `{ sportType, sportStatus, time, distance }`。使用设备运动类型，时长为秒、距离为米。Flutter 调用状态为 1 开始、2 暂停、3 继续、4 停止、6 同步。 |
| `f2s_shut_down` | 无参，向已连接设备发送关机指令。 |
| `f2s_OpenHRV` | `{ open: 1 或 0 }`。启停手动 HRV。读数通过 `s2f_HrvStressData` 上报，样本的 `metric` 为 `hrv`。Android 的 `value` 取设备原生 HRV 数值，iOS 取 RRI 报告中的 RMSSD（毫秒）。 |
| `f2s_OpenBp` | Flutter 声明了无参方法，两端正式蓝牙桥均未实现血压测量，返回 `UNSUPPORTED_METHOD`。 |

## 闹钟、提醒与系统权限

| 方法 | 参数和行为 |
| --- | --- |
| `f2s_add_alarm` | 3.0.0 两个平台均返回 `UNSUPPORTED_METHOD`。 |
| `f2s_req_alarm_data` | 3.0.0 两个平台均返回 `UNSUPPORTED_METHOD`。 |
| `f2s_alarm_setting` | 3.0.0 两个平台均返回 `UNSUPPORTED_METHOD`。 |
| `f2s_alarm_command` | 3.0.0 两个平台均返回 `UNSUPPORTED_METHOD`。 |
| `f2s_Set_Sedentary_Reminder` | `{ switchFlag, startHour, startMin, endHour, endMin, repeat }`。开关取 0、1。星期掩码可沿用 Flutter 的有符号字节，也可传 0–255。Android 按原字节发送，iOS 取低七位。例如 Flutter 传 -1 表示全周。 |
| `f2s_Set_Drink_Remind` | `{ switchFlag, startHour, startMin, endHour, endMin, interval }`。间隔为设备档位，例如 0 表示 30 分钟、1 表示 60 分钟。 |
| `f2s_Set_Drug_Alarm` | 3.0.0 两个平台均返回 `UNSUPPORTED_METHOD`。 |
| `f2s_onOff_msg_switch` / `f2s_call_notification` | `{ isOpen: true 或 false }`。分别设置消息与来电提醒。Android 更新原库接收偏好，系统授权另行处理。iOS 将对应设置发送到设备。 |
| `f2s_isNotificationListenerEnabled` | Android，无参。返回布尔值，表示宿主的通知监听服务是否已获系统授权。 |
| `f2s_openNotificationListenerSettings` | Android，无参。打开系统通知使用权设置，返回应用后可重新查询授权。 |
| `f2s_check_call_permissions` | Android，无参。检查并按需请求来电提醒所需系统权限，返回布尔值。 |

iOS 对上述三项 Android 系统权限方法返回 `UNSUPPORTED_METHOD`。Android 蓝牙写操作成功时沿用字符串 `"success"`。

iOS 在设备就绪后按调用顺序将普通写操作交给原生队列，入队即返回 `true`。用户资料、手势控制和发起配对分别等待各自的设备回执，成功值依次为 `true`、`"success"`、`"success"`。固件升级期间独占设备命令通道。

## 设备事件

`on('事件名', callback)` 将设备数据对象作为回调的唯一参数，并返回移除该订阅的函数。需要整程采集的应用应在业务服务中持有订阅。连接期间可能同时收到历史与实时记录，遍历整批数据，按设备、时间和样本类型保存。`s2f_HrvStressData` 同时上报多种指标，去重时还要包含每条样本的 `metric`。 [字段类型](../coolwear/index.d.ts)

| 事件 | 主要字段 |
| --- | --- |
| `s2f_ScanBle` | 共同字段为 `deviceName, deviceRssi, connectionState`。Android 提供 `deviceMac`，广播中能解析到时还会提供 `deviceId` 或 `deviceType`。iOS 提供 `uuidString` 和可能为空的 `deviceMac`。 |
| `s2f_ScanEnd` | `{ state }`，本轮扫描结束。 |
| `s2f_ConnectState` | `{ state }`，状态数字见上。握手失败时可附带 `code, message`。 |
| `s2f_ConnectBle` | 设备就绪，含平台地址、`deviceName, deviceVersion, deviceType, deviceId, connectionState`。`deviceId` 来自设备信息，未知的 `deviceType` 为 −1。iOS 的 `deviceVersion` 沿用 Flutter 的五段格式，第二段硬件编号用小写十六进制，例如 `871.1a.2.3.4`。 |
| `s2f_BatteryInfo` | `{ battery, chargerStatus }`。电量为百分比，充电状态可以用 `Boolean(chargerStatus)` 读取。 |
| `s2f_StepInfo` | `{ startTime, step, duration, distance, calories }`。一次一条活动记录。 |
| `s2f_HeartRateData` / `s2f_O2Data` / `s2f_HrvStressData` / `s2f_TemperatureData` | `{ resultData: [{ startTime, value, type }] }`。时间为 Unix 秒。1 手动，2 历史，运动心率使用 3。心率单位 bpm、血氧单位 %。HRV／压力样本另含 `metric` 用于区分指标，Android 未区分来源时 `type=0`。 |
| `s2f_SleepData` | `{ resultData: [{ startTime, endTime, totalTime, deepTime, lightTime, remTime, wakeupTime?, sleepDetail }] }`。iOS 按阶段 4 累计清醒分钟。Android 1.4.3 未提供可靠的清醒时长，本版 Android 事件省略 `wakeupTime`。可累计 `sleepDetail` 里有时长的阶段 4；若明细没有这类分段，显示未知。 |
| `s2f_DetectionStatus` | `{ controlType, controlState }`。设备上报当前测量类型、启停状态。 |
| `s2f_AutoMonitorState` | `{ autoHrOpen, autoSpo2Open, timeInterval }`。 |
| `s2f_FunctionControlItems` | 设备能力，包括 `gestureItemFlag, hrvItemFlag, temperatureItemFlag, notifyItemFlag, touchScreenItemFlag, incomingCallItemFlag, leftRightHandItemFlag`。Android 只上报前三项支持标志。iOS 还把设备的通知、触屏、来电和辅助功能开关映射到后四个字段，缺失值按 `false` 上报。 |
| `s2f_GestureControl` | `{ controlType }`。 |
| `s2f_TakePhoto` | `{ isOPen }`，注意原生字段的大小写。 |
| `s2f_AlarmData` / `s2f_AlarmDataList` | 为兼容旧版保留事件名，本版两端原生库均不上报。 |
| `s2f_AlarmReminderData` / `s2f_AlarmSettingData` | 为兼容旧版保留事件名，本版两端原生库均不上报。 |
| `s2f_SedentaryReminder` / `s2f_DrinkReminder` | 包含 `switchFlag, startHour, startMin, endHour, endMin`，久坐额外含 `repeat`，饮水额外含 `interval`。 |
| `s2f_DrugReminder` | 为兼容旧版保留事件名，本版两端原生库均不上报。 |
| `s2f_OtaProgress` | `{ otaProgress, status, code?, message? }`，进度为 0–100。 |

## 固件升级

1. 核对设备型号、当前版本、目标版本和固件。Android 接受 App 可读取的本机绝对路径。来自 `content://` 的文件可先复制到 App 本地目录。iOS 接受绝对路径或 `file://`。绝对路径可供两端共用。
2. 订阅 `s2f_OtaProgress` 后调用 `invokeMethod('f2s_startOta', { filePath, oldVersion, newVersion })`。三个字段均为非空字符串。Android 在后台解析固件，解析失败通过进度事件报告 `INVALID_FIRMWARE`。iOS 先请求设备升级状态，20 秒无响应以 `OTA_STATUS_TIMEOUT` 拒绝启动。
3. `status` 取 `transferring`（传输中）、`sent`（文件发送结束）、`failed`（失败），Android 中断时还会报告 `disconnected`。Android 检查设备完成状态、长度和 CRC，等待进度或终态 45 秒无响应会报告 `OTA_TIMEOUT`。iOS 的 `sent` 来自原生库发送完成回调。
4. 收到终态后等待设备重启、重新连接，从新的 `s2f_ConnectBle.deviceVersion` 核对安装版本。传输中即使显示 100% 也应继续监听终态。
