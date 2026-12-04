# Coolwear BLE API 参考

本页按应用接入顺序列出 36 条命令和 24 个设备事件。示例适用于装有 `Coolwear-Ble` 插件的经典 uni-app App。iOS 部分描述对应版本 iOS 原生插件的行为，使用时须先集成带 iOS 静态库的插件。每个命令、事件及其类型均可在项目的 `sdk/coolwear/` 目录中按名称查找。

## 选择调用入口

| 入口 | 调用方式 |
| --- | --- |
| `@/sdk/coolwear/sender/<命令名>.js` | 默认导出的函数接受一个参数对象，返回 Promise。无参命令可直接调用。 |
| `@/sdk/coolwear/receiver/<事件名>.js` | 默认导出的函数接受回调，返回取消订阅函数。 |
| `@/sdk/coolwear/index.js` 的 `invokeMethod`、`on` | `await invokeMethod('f2s_…', params)` 调命令，`const off = on('s2f_…', handler)` 订阅，`off()` 取消本次订阅。名称区分大小写。`bridgeChannel.invokeMethod`、`bridgeChannel.on` 与二者相同。 |
| 同一入口的 `coolwear` | 提供 `initialize()`、`connect(device)` 等便利方法，这些方法和按名称调用共用同一会话。使用业务便利方法及 `coolwear.command(method, params?)` 前，先等待 `coolwear.initialize()`。也可用 `coolwear.invokeMethod` 直接调用原生命令。 |
| 同一入口的 `Events`、`ConnectionState`、`CoolwearError` | 分别为事件名常量、状态值常量和调用异常类型。事件处理函数收到数据对象本身。 |

命令的 Promise 与设备事件各有自己的返回时机。例如连接命令返回后仍需等待设备就绪；测量命令返回后，读数通过事件到达。Android 普通写操作返回字符串 `"success"`。iOS 普通写操作入队后返回 `true`，其中用户资料、手势和系统配对三条命令等待设备应答，分别返回 `true`、`"success"`、`"success"`。查询状态与权限的返回值见下表。业务代码可以直接使用 `await` 和 `catch` 判断调用结果。

## 扫描、连接和绑定

| 命令 | 参数 | 何时使用及返回 |
| --- | --- | --- |
| `f2s_OpenBle` | 无 | 用户同意后打开 App 的蓝牙会话。Android 在空闲时会自动开始扫描；iOS 等待蓝牙可用后返回，需再调用扫描命令。便利方法 `initialize()` 完成时返回 `undefined`。 |
| `f2s_ScanBle` | 无 | 开始发现设备，结果逐条到达 `s2f_ScanBle`。便利方法 `startScan()`。 |
| `f2s_StopScanBle` | 无 | 停止本轮扫描，正在扫描时会产生 `s2f_ScanEnd`。便利方法 `stopScan()`。 |
| `f2s_ConnectBle` | `{ mac, devName?, deviceType?, customerId? }` | `mac` 为字符串，Android 取扫描结果的 `deviceMac`，iOS 取 `uuidString`。其余取同一结果的 `deviceName, deviceType, deviceId`，`customerId` 按字符串传入。便利方法 `connect(device)` 直接接收扫描结果。 |
| `f2s_ConnectState` | 无 | 返回状态数字。便利方法 `getConnectionState()`。 |
| `f2s_ReconnectBle` | `{ mac, name }` | `mac`、`name` 为上次成功连接的同平台地址和名称。Android 核对本地绑定，iOS 用 UUID 取回外设。便利方法 `reconnect(device)` 接收保存的设备对象。 |
| `f2s_DisConnectBle` | `{ mac }` | 主动断开，保留绑定。传入目标地址可校验当前设备。便利方法 `disconnect()` 断开当前连接。 |
| `f2s_UnbindBle` | 无 | Android 在设备就绪后发起解绑，等待回执并清理本机绑定；iOS 调用原生库解除绑定。应用在 Promise 完成后删除自己保存的设备。便利方法 `unbind()`。 |
| `f2s_CreateBond` | 无 | Android 在尚未配对时发起系统配对，可能出现系统对话框。iOS 向设备发送启用系统配对的命令。 |
| `f2s_CloseBle` | 无 | 停止扫描并断开当前设备，结束 App 这一轮蓝牙会话。需要再次使用时重新打开。 |

`ConnectionState` 的取值为 `idle=0`、`scanning=1`、`scanned=2`、`connecting=3`、`connected=4`、`disconnecting=5`、`disconnected=6`。Android 的链路状态 4 可能早于协议握手完成。两端统一以 **`s2f_ConnectBle`** 作为业务命令的起点，用事件里的平台地址核对所选设备。扫描结果的 `deviceId` 是产品标识，同款设备可能相同。

下面的函数注册监听并打开扫描页，接入方在用户点击一条扫描结果时调用 `select(device)`，页面销毁时调用 `dispose()`。用于持续保存健康数据的监听适合放在应用级服务中。

```js
import { coolwear, Events } from '@/sdk/coolwear/index.js'

export async function openDevicePicker(showDevice, onReady) {
  let selectedAddress
  const addressOf = device => (device.uuidString || device.deviceMac || '').toUpperCase()
  const offScan = coolwear.on(Events.deviceFound, showDevice)
  const offReady = coolwear.on(Events.connected, device => {
    if (selectedAddress && addressOf(device) === selectedAddress) return onReady(device)
  })
  const select = async device => {
    selectedAddress = addressOf(device)
    await coolwear.stopScan()
    await coolwear.connect(device)
  }
  const dispose = async () => {
    offScan()
    offReady()
    await coolwear.stopScan()
  }

  try {
    await coolwear.initialize()
    await coolwear.startScan()
  } catch (error) {
    offScan()
    offReady()
    throw error
  }
  return { select, dispose }
}
```

## 测量与设备控制

下表中的 `open` 为数字，1 开启、0 关闭。`isOpen` 和便利方法的 `enabled` 均为布尔值。先订阅对应的事件，再开启上报或手动测量。

| 命令 | 参数 | 行为及便利方法 |
| --- | --- | --- |
| `f2s_SetDataSwitch` | `{ open }` | 控制设备数据传输。每次连接握手会先关闭历史上报，应用准备好接收和保存数据后调用 `setDataReporting(true)`。原生库处理设备端的确认。 |
| `f2s_OpenHeartRate` | `{ open }` | 启停手动心率。便利方法 `setMeasurement('heartRate', enabled)`。结果见 `s2f_HeartRateData`。 |
| `f2s_OpenO2` | `{ open }` | 启停手动血氧。便利方法 `setMeasurement('spo2', enabled)`。结果见 `s2f_O2Data`。 |
| `f2s_OpenStress` | `{ open }` | 启停 HRV／压力测量。`setMeasurement('stress', enabled)` 和 `setMeasurement('hrv', enabled)` 均使用这条命令，结果见 `s2f_HrvStressData`。 |
| `f2s_OpenHRV` | `{ open }` | Android 提供的独立命令名，控制同一 HRV 开关。iOS 返回 `UNSUPPORTED_METHOD`。 |
| `f2s_OpenBp` | 无 | 当前 Android 和 iOS 插件均返回 `UNSUPPORTED_METHOD`，无对应的血压数据事件。 |
| `f2s_AutoMonitor` | `{ autoHrOpen, autoSpo2Open, timeInterval }` | 两个布尔值控制自动心率和血氧，间隔为整数分钟。`setAutoMonitor(settings)` 接受 1–255，设备支持的采样间隔由型号决定。 |
| `f2s_mbi` | `{ sex, age, height, weight, userId? }` | 用户资料。性别 0 男、1 女，年龄为 0–255 岁，身高 1–255 厘米，体重 1–255 千克，均用整数。用户编号 0–4294967295，默认 0。便利方法 `setUserProfile(profile)`。 |
| `f2s_FindDevice` | `{ open }` | 启停查找设备。便利方法 `findDevice(enabled = true)`。 |
| `f2s_GestureControl` | `{ controlType }` | 设置设备手势模式。跨平台传 0–5 的整数，具体动作以产品支持情况为准。 |
| `f2s_take_photo` | `{ isOpen }` | 进入或退出拍照模式，监听 `s2f_TakePhoto` 获取设备触发。手机端相机由宿主处理。便利方法 `setCameraEnabled(enabled)`。 |
| `f2s_app_sport_cmd` | `{ sportType, sportStatus, time, distance }` | `sportType` 为目标设备的运动类型编号（0–255）；`sportStatus` 常用值为 1 开始、2 暂停、3 继续、4 停止、6 同步。`time` 是秒，`distance` 是米，均为 0–2147483647 的整数。便利方法 `setWorkout(workout)`。 |
| `f2s_shut_down` | 无 | 向当前就绪的设备发送关机命令。 |

## 闹钟、提醒与通知

| 命令 | 参数 | 行为及便利方法 |
| --- | --- | --- |
| `f2s_add_alarm` | `{ idx, type, onOff, repeat, hour, min, count, interval, dur, label }` | 写入一条闹钟，字段见下。以相同编号更新，删除时同样带全字段。便利方法 `setAlarm(alarm)`。 |
| `f2s_req_alarm_data` | 无 | 读取设备闹钟，结果由事件返回。便利方法 `requestAlarms()`。 |
| `f2s_alarm_setting` | `{ gestureSwitch, action, callFlag, alarmFlag }` | 手势、来电、闹钟开关用布尔值；`action` 为 0 稍后提醒、1 停止。 |
| `f2s_alarm_command` | `{ idx, action }` | 对编号 1–16 的闹钟执行指定动作，0 稍后提醒、1 停止。 |
| `f2s_Set_Sedentary_Reminder` | `{ switchFlag, startHour, startMin, endHour, endMin, repeat }` | 设置久坐提醒时段。星期掩码 `repeat` 接受 −128 至 255；Android 发送该字节，iOS 取低七位。全周可传 −1。便利方法 `setSedentaryReminder(reminder)`。 |
| `f2s_Set_Drink_Remind` | `{ switchFlag, startHour, startMin, endHour, endMin, interval }` | 设置饮水提醒。跨平台请传档位 0、1、2、3，分别对应 30、60、120、180 分钟，实际可选档位以设备为准。便利方法 `setDrinkReminder(reminder)`。 |
| `f2s_Set_Drug_Alarm` | `{ switchFlag, startDate, numDays, clocks }` | `startDate` 为 Unix 秒（0–4294967295），`numDays` 为 1–255 天。`clocks` 为最多 5 个 `{ hour, min }` 组成的数组。便利方法 `setMedicationReminder(reminder)`。 |
| `f2s_onOff_msg_switch` | `{ isOpen }` | 开关消息提醒。Android 保存转发偏好，转发还需要系统授予通知使用权；iOS 将开关写入设备。 |
| `f2s_call_notification` | `{ isOpen }` | 开关来电提醒。Android 开启时检查电话功能并按需申请权限，开启成功后保存转发偏好；iOS 将开关写入设备。 |
| `f2s_isNotificationListenerEnabled` | 无 | Android 返回布尔值，表示此 App 的通知监听服务是否获授权。iOS 返回 `UNSUPPORTED_METHOD`。 |
| `f2s_openNotificationListenerSettings` | 无 | Android 打开系统通知使用权页面。回到 App 后再次查询授权。iOS 返回 `UNSUPPORTED_METHOD`。 |
| `f2s_check_call_permissions` | 无 | Android 检查电话功能，按需在前台请求 `READ_PHONE_STATE` 和 `READ_CALL_LOG`，返回布尔值。iOS 返回 `UNSUPPORTED_METHOD`。 |

三个日常提醒的 `switchFlag` 都用数字 0 或 1。所有时段及闹钟的小时为 0–23，分钟为 0–59。

| 闹钟字段 | 写入值 |
| --- | --- |
| `idx, type, onOff` | `idx` 为 1–16；`type` 为保留类型字节，普通闹钟可填 0；`onOff` 为 0 删除、1 关闭、2 开启。 |
| `repeat, hour, min` | `repeat` 为 0–255 的星期掩码，最高位为重复标志，低七位按星期日至星期六排列。`0x7F` 单次，`0xFF` 每天。 |
| `count, interval, dur` | 重复提醒次数、间隔分钟、每次持续秒数。使用设备支持的次数（例如 0、1、3、5、7、9）；iOS 对这三个字段的最大写入值分别为 9、30、60。 |
| `label` | 字符串。跨平台请控制在 30 个 UTF-8 字节以内。Android 拒绝超长标签，iOS 最多写入前 30 个字节。 |

例如，以下调用设置每天早上 7:30 的闹钟，并订阅回读结果。Android 每次回调含一条，iOS 每次可含多条，按 `idx` 合并即可。

```js
import { coolwear, Events } from '@/sdk/coolwear/index.js'

// 在设备就绪以后调用，页面销毁时调用返回的取消订阅函数。
export async function configureAlarm(showAlarm) {
  const off = coolwear.on(Events.alarms, ({ alarms }) => alarms.forEach(showAlarm))
  try {
    await coolwear.setAlarm({
      idx: 1, type: 0, onOff: 2, repeat: 0xFF, hour: 7, min: 30,
      count: 1, interval: 5, dur: 10, label: '早晨'
    })
    await coolwear.requestAlarms()
    return off
  } catch (error) {
    off()
    throw error
  }
}
```

## 设备事件

`on` 或单事件文件的回调只接收该事件的数据。下表第二列是可从 `Events` 取用的常量名，例如 `Events.heartRate` 等于 `'s2f_HeartRateData'`。监听从注册时生效。给每个页面或服务保存自己的取消函数，在对应生命周期结束时调用。

| 事件 | Events 常量 | 回调数据 |
| --- | --- | --- |
| `s2f_ScanBle` | `deviceFound` | 一次一台。`deviceMac` 为 Android 地址，iOS 使用 `uuidString`；`deviceName, deviceType, deviceId, deviceRssi, connectionState` 来自扫描。按平台地址更新同一设备的信号强度。 |
| `s2f_ScanEnd` | `scanEnded` | `{ state: true }`，本轮扫描结束。 |
| `s2f_ConnectState` | `connectionState` | `{ state: number, code?: string, message?: string }`。断开时清除本次会话的就绪状态。 |
| `s2f_ConnectBle` | `connected` | 设备就绪。`deviceName, deviceVersion, deviceId, deviceType, connectionState` 及平台地址。iOS 五段版本的第二段为小写十六进制，例如 `871.1a.2.3.4`。 |
| `s2f_BatteryInfo` | `battery` | `{ battery, chargerStatus }`，电量百分比；可用 `Boolean(chargerStatus)` 得到充电状态。 |
| `s2f_StepInfo` | `activity` | 每次一条 `{ startTime, step, duration, distance, calories }`。开始时间为 Unix 秒，步数单位为步，时长为秒，距离为米，能量为卡（显示 kcal 时除以 1000）。 |
| `s2f_HeartRateData` | `heartRate` | `{ resultData: Sample[] }`，心率，单位 bpm；`type` 可为 1、2、3。 |
| `s2f_O2Data` | `spo2` | 同上，血氧饱和度，单位 %；`type` 可为 1、2。 |
| `s2f_HrvStressData` | `hrvStress` | 同上，HRV／压力共用样本值；`type` 可为 1、2。手动测量时可将事件与应用当前发起的测量关联。 |
| `s2f_TemperatureData` | `temperature` | 同上，历史温度，单位 °C；`type=2`。原生层已换算，读到 `36.5` 时可直接显示。 |
| `s2f_SleepData` | `sleep` | `{ resultData: SleepRecord[] }`。记录含 `startTime, endTime, totalTime, deepTime, lightTime, remTime?, wakeupTime?, sleepDetail`，起止为 Unix 秒，各时长为分钟。详见下例。 |
| `s2f_DetectionStatus` | `measurementState` | `{ controlType, controlState }`，设备报告的测量类型和状态码。数值样本通过相应测量事件交付。 |
| `s2f_AutoMonitorState` | `autoMonitor` | `{ autoHrOpen, autoSpo2Open, timeInterval }`，开关为布尔值，间隔为分钟。 |
| `s2f_FunctionControlItems` | `capabilities` | 布尔字段 `gestureItemFlag, hrvItemFlag, temperatureItemFlag, notifyItemFlag, touchScreenItemFlag, incomingCallItemFlag, leftRightHandItemFlag`，分别对应手势、HRV、温度、通知、触屏、来电及左右手设置。 |
| `s2f_GestureControl` | `gesture` | `{ controlType }`，设备当前的手势模式编号。 |
| `s2f_TakePhoto` | `camera` | `{ isOPen }`，设备的相机触发或模式状态。注意上报拼写为 `isOPen`，写入时为 `isOpen`。 |
| `s2f_AlarmData` | 用事件名 | Android 回读一条闹钟，字段见表后说明。 |
| `s2f_AlarmDataList` | `alarms` | iOS 回读 `{ alarms: [...] }`，一次查询可能多次回调。`coolwear.on(Events.alarms, handler)` 会把 Android 单条上报也转换成同一格式。单事件文件、顶层 `on`、`bridgeChannel.on` 均保留各平台原始事件。 |
| `s2f_AlarmReminderData` | `alarmReminder` | 当前触发的闹钟，字段同闹钟回读对象。 |
| `s2f_AlarmSettingData` | `alarmSettings` | `{ gestureSwitch, action, callFlag, alarmFlag }`，上报值为数字。 |
| `s2f_SedentaryReminder` | `sedentaryReminder` | `{ switchFlag, startHour, startMin, endHour, endMin, repeat }`。 |
| `s2f_DrinkReminder` | `drinkReminder` | `{ switchFlag, startHour, startMin, endHour, endMin, interval }`。 |
| `s2f_DrugReminder` | `medicationReminder` | `{ switchFlag, startDate, numDays, clocks: [{ hour, min }] }`，开始日期为 Unix 秒。 |
| `s2f_OtaProgress` | `ota` | `{ otaProgress, status, code?, message? }`，进度为 0–100，终态见下节。 |

单条 **测量样本** 的形式为 `{ startTime, value, type }`。时间戳单位为秒，转为 JS 日期使用 `new Date(startTime * 1000)`。`type=1` 为实时／手动，`2` 为历史，`3` 为运动心率。一批可能包含多条记录，遍历整个 `resultData`。如需在重连后合并记录，可保留平台设备地址、事件名、时间和来源类型。

**睡眠明细** `sleepDetail` 是按时间排列的 JSON 字符串，解析后例如 `[{"3":18},{"2":30},{"5":12},{"4":2}]`。每项的键是阶段，值是分钟，2 深睡、3 浅睡、4 清醒、5 对应 `remTime`。总时长包含这段记录中的清醒时间，计算实际睡眠时间时按所需阶段求和。

**闹钟回读** 使用字段 `idx, type, onoff, repeat, hour, min, count, interval, dur, tag`。Android 的 `tag` 是有符号字节数组的字符串（例如 `"[65, 0, ...]"`），解码时先将每项转换为无符号字节，去掉结尾填充的零，再按 UTF-8 解码；iOS 的 `tag` 直接为标签文本。Android 的 `repeat` 等字节可能上报负值，读取其位标志可用 `repeat & 0xff`。写回闹钟时使用参数名 `onOff` 和 `label`。

## 固件升级

`f2s_startOta` 和 `coolwear.startOta(options)` 接受 `{ filePath, oldVersion, newVersion }`，三个字段均请提供非空字符串。设备就绪后，用 `s2f_ConnectBle.deviceVersion` 填写当前版本，以设备型号所对应的固件文件及其目标版本填写另外两项。

1. 准备 App 可读的本地文件。Android 需要原生文件系统的绝对路径；`content://` 或下载得到的虚拟路径须先复制或转换。iOS 支持本地绝对路径和 `file://` URL。
2. 先订阅 `s2f_OtaProgress`，再调用升级命令，同时处理 Promise 拒绝和后续失败事件。Android 后台解析文件，解析失败通过事件报告。iOS 查询设备状态，20 秒未获响应时启动调用以 `OTA_STATUS_TIMEOUT` 拒绝。传输期间暂停其他设备写入，iOS 会拒绝冲突命令。
3. `transferring` 更新进度，`sent` 表示原生库已完成文件传输。Android 会核对设备完成状态、文件长度与 CRC。即使进度先到 100，也要等终态。Android 的 `disconnected` 和 `failed`、iOS 的 `failed` 都结束本次传输；记录 `code` 与 `message`（若有）。
4. `sent` 后等待设备重启并重连，从新收到的 `s2f_ConnectBle.deviceVersion` 核对安装版本。Android 45 秒未收到进度或结束状态会报告 `OTA_TIMEOUT` 并断开，重新连接就绪后再发起新的升级。

## 处理调用错误

Promise 拒绝时通过 `error.code` 分类，用 `error.message` 查看具体原因。Android 在请求蓝牙权限时可能附带 `error.denied` 和 `error.deniedAlways` 字符串数组。以下为接入时常见的错误及处理方式。

| 错误码 | 处理 |
| --- | --- |
| `PLUGIN_UNAVAILABLE` | 检查当前 App 基座、插件名及该平台二进制；编译包含插件的自定义基座后再运行。 |
| `NOT_INITIALIZED`、`BLE_NOT_READY`、`BLUETOOTH_UNAVAILABLE` | 检查系统蓝牙状态，等待打开会话成功，再开始扫描或发送命令。 |
| `PERMISSION_DENIED`、`PERMISSION_ERROR` | 核对本次功能使用的系统权限。蓝牙权限被永久拒绝时，提示用户在系统设置中授权。 |
| `INVALID_ARGUMENT`、`UNSUPPORTED_METHOD` | 核对名称大小写、平台支持、参数类型与取值，连接参数须来自当前平台的扫描结果。 |
| `DEVICE_NOT_CONNECTED`、`DEVICE_HANDSHAKE_FAILED`、`DEVICE_DISCONNECTED` | 设备就绪后再操作；握手失败或中断时通过连接状态更新界面，重新连接。 |
| `DEVICE_NOT_FOUND`、`NO_BOUND_DEVICE`、`DEVICE_MISMATCH` | 检查已选设备、平台地址和保存的绑定；需要时重新扫描并连接。 |
| `DEVICE_BUSY`、`OTA_BUSY`、`PERMISSION_REQUEST_IN_PROGRESS` | 等待当前操作结束。切换设备前先断开当前设备。 |
| `COMMAND_TIMEOUT`、`BRIDGE_ERROR`、`NATIVE_ERROR` | 记录命令名、错误消息和当前连接状态。普通原生调用在 30 秒未返回时超时；Android 弹出通话授权的两个调用会等待用户选择。 |
| `UNBIND_TIMEOUT`、`UNBIND_FAILED`、`UNBIND_CLEANUP_FAILED` | 保留应用内的绑定信息，检查设备当前连接及系统配对状态后再处理。 |
| `INVALID_FIRMWARE`、`OTA_FILE_ERROR`、`OTA_FILE_MISMATCH`、`OTA_STATUS_ERROR`、`OTA_STATUS_TIMEOUT`、`OTA_TIMEOUT` | 核对本地文件、设备型号、版本和当前连接，查看启动异常或升级事件中的详细信息。 |
