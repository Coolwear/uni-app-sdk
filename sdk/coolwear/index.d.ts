export interface Device {
  /** 广播或原生库提供的产品标识 */
  deviceId?: string | number
  deviceName?: string
  deviceMac?: string
  /** iOS 外设 UUID */
  uuidString?: string
  deviceRssi?: number
  deviceType?: number
  deviceVersion?: string
  connectionState?: number
}
export type Measurement = 'heartRate' | 'spo2' | 'stress' | 'hrv'
export interface Sample { startTime: number; value: number; type: number }
export interface HrvStressSample extends Sample {
  /** Android 压力、两端 HRV，或 iOS 产品定义的原始测量值 */
  metric: 'stress' | 'hrv' | 'device'
  /** iOS RRI 报告按设备实际字段提供，RMSSD 单位为毫秒 */
  meanRR?: number; sdnn?: number; rmssd?: number; pnn50?: number; meanHR?: number
  validCount?: number; rejectedCount?: number; quality?: number; flags?: number
}
export interface SleepRecord {
  startTime: number; endTime: number; totalTime: number; deepTime: number; lightTime: number
  remTime?: number; wakeupTime?: number; sleepDetail: string
}
export interface AutoMonitor { autoHrOpen: boolean; autoSpo2Open: boolean; timeInterval: number }
export interface UserProfile { sex: 0 | 1; age: number; height: number; weight: number; userId?: number }
export interface OtaOptions { filePath: string; newVersion: string; oldVersion: string }
export interface Workout { sportType: number; sportStatus: 0 | 1 | 2 | 3 | 4 | 5 | 6; time: number; distance: number }
export interface ReminderWindow { switchFlag: 0 | 1; startHour: number; startMin: number; endHour: number; endMin: number }
export interface MedicationReminder { switchFlag: 0 | 1; startDate: number; numDays: number; clocks: { hour: number; min: number }[] }
export interface Alarm { idx: number; type: number; onOff: number; repeat: number; hour: number; min: number; count: number; interval: number; dur: number; label: string }
export type ReportedAlarm = Omit<Alarm, 'onOff' | 'label'> & { onoff: number; tag: string }

type NoParams = Record<string, never>
type OpenSwitch = { open: 0 | 1 }
type NotificationSwitch = { isOpen: boolean }
/** Olaveil BLE MethodChannel 的方法名和业务参数。 */
export interface NativeMethods {
  f2s_OpenBle: NoParams
  f2s_CloseBle: NoParams
  f2s_ScanBle: NoParams
  f2s_StopScanBle: NoParams
  f2s_ConnectBle: { mac: string; devName?: string; deviceType?: number | null; customerId?: string }
  f2s_ReconnectBle: { name: string; mac: string }
  f2s_DisConnectBle: { mac: string }
  f2s_UnbindBle: NoParams
  f2s_ConnectState: NoParams
  f2s_mbi: UserProfile
  f2s_SetDataSwitch: OpenSwitch
  f2s_OpenHeartRate: OpenSwitch
  f2s_OpenO2: OpenSwitch
  f2s_OpenStress: OpenSwitch
  /** 独立 HRV 测量命令，iOS 使用 RRI HRV。 */
  f2s_OpenHRV: OpenSwitch
  /** Flutter 有调用声明；当前两端均拒绝为 UNSUPPORTED_METHOD。 */
  f2s_OpenBp: NoParams
  f2s_AutoMonitor: AutoMonitor
  f2s_FindDevice: OpenSwitch
  f2s_GestureControl: { controlType: number }
  f2s_CreateBond: NoParams
  f2s_onOff_msg_switch: NotificationSwitch
  f2s_call_notification: NotificationSwitch
  f2s_isNotificationListenerEnabled: NoParams
  f2s_openNotificationListenerSettings: NoParams
  f2s_check_call_permissions: NoParams
  f2s_take_photo: NotificationSwitch
  f2s_app_sport_cmd: Workout
  f2s_add_alarm: Alarm
  f2s_req_alarm_data: NoParams
  f2s_alarm_setting: { gestureSwitch: boolean; action: number; callFlag: boolean; alarmFlag: boolean }
  f2s_alarm_command: { idx: number; action: number }
  f2s_Set_Sedentary_Reminder: ReminderWindow & { repeat: number }
  f2s_Set_Drink_Remind: ReminderWindow & { interval: 0 | 1 | 2 | 3 }
  f2s_Set_Drug_Alarm: MedicationReminder
  f2s_shut_down: NoParams
  f2s_startOta: OtaOptions
}
export type NativeResult<M extends keyof NativeMethods> =
  M extends 'f2s_ConnectState' ? number :
  M extends 'f2s_isNotificationListenerEnabled' | 'f2s_check_call_permissions' ? boolean :
  M extends 'f2s_OpenBp' | 'f2s_add_alarm' | 'f2s_req_alarm_data' | 'f2s_alarm_setting' | 'f2s_alarm_command' | 'f2s_Set_Drug_Alarm' ? never : true | 'success'

export function invokeMethod<M extends keyof NativeMethods>(
  method: M, ...args: NativeMethods[M] extends NoParams ? [params?: NoParams] : [params: NativeMethods[M]]
): Promise<NativeResult<M>>
export function on<E extends keyof EventPayloads>(event: E, handler: (data: EventPayloads[E]) => void): () => void
export const bridgeChannel: Readonly<{ invokeMethod: typeof invokeMethod; on: typeof on }>

export const Events: {
  readonly deviceFound: 's2f_ScanBle'; readonly scanEnded: 's2f_ScanEnd'
  readonly connectionState: 's2f_ConnectState'; readonly connected: 's2f_ConnectBle'
  readonly battery: 's2f_BatteryInfo'; readonly activity: 's2f_StepInfo'
  readonly heartRate: 's2f_HeartRateData'; readonly spo2: 's2f_O2Data'
  readonly hrvStress: 's2f_HrvStressData'; readonly sleep: 's2f_SleepData'
  readonly temperature: 's2f_TemperatureData'; readonly measurementState: 's2f_DetectionStatus'
  readonly autoMonitor: 's2f_AutoMonitorState'; readonly capabilities: 's2f_FunctionControlItems'
  readonly gesture: 's2f_GestureControl'; readonly camera: 's2f_TakePhoto'; readonly ota: 's2f_OtaProgress'
  readonly alarms: 's2f_AlarmDataList'; readonly alarmReminder: 's2f_AlarmReminderData'; readonly alarmSettings: 's2f_AlarmSettingData'
  readonly sedentaryReminder: 's2f_SedentaryReminder'; readonly drinkReminder: 's2f_DrinkReminder'; readonly medicationReminder: 's2f_DrugReminder'
}
export const ConnectionState: Readonly<{
  idle: 0; scanning: 1; scanned: 2; connecting: 3; connected: 4; disconnecting: 5; disconnected: 6
}>
export interface EventPayloads {
  s2f_ScanBle: Device
  s2f_ScanEnd: { state: boolean }
  s2f_ConnectBle: Device
  s2f_ConnectState: { state: number; code?: string; message?: string }
  s2f_BatteryInfo: { battery: number; chargerStatus: boolean | number }
  s2f_StepInfo: { startTime: number; step: number; duration: number; distance: number; calories: number }
  s2f_HeartRateData: { resultData: Sample[] }
  s2f_O2Data: { resultData: Sample[] }
  s2f_HrvStressData: { resultData: HrvStressSample[] }
  s2f_SleepData: { resultData: SleepRecord[] }
  s2f_TemperatureData: { resultData: Sample[] }
  s2f_AutoMonitorState: AutoMonitor
  s2f_DetectionStatus: { controlType: number; controlState: number }
  s2f_GestureControl: { controlType: number }
  s2f_TakePhoto: { isOPen: number | boolean }
  s2f_FunctionControlItems: {
    gestureItemFlag: boolean; hrvItemFlag: boolean; temperatureItemFlag: boolean
    notifyItemFlag?: boolean; touchScreenItemFlag?: boolean; incomingCallItemFlag?: boolean; leftRightHandItemFlag?: boolean
  }
  s2f_OtaProgress: { otaProgress: number; status: 'transferring' | 'sent' | 'failed' | 'disconnected'; code?: string; message?: string }
  s2f_AlarmData: ReportedAlarm
  s2f_AlarmDataList: { alarms: ReportedAlarm[] }
  s2f_AlarmReminderData: ReportedAlarm
  s2f_AlarmSettingData: { gestureSwitch: number; action: number; callFlag: number; alarmFlag: number }
  s2f_SedentaryReminder: ReminderWindow & { repeat: number }
  s2f_DrinkReminder: ReminderWindow & { interval: number }
  s2f_DrugReminder: MedicationReminder
}
export class CoolwearError extends Error {
  constructor(code: string, message: string)
  code: string
  denied?: string[]
  deniedAlways?: string[]
}
export interface Coolwear {
  invokeMethod: typeof invokeMethod
  initialize(): Promise<void>
  on<E extends keyof EventPayloads>(event: E, handler: (data: EventPayloads[E]) => void): () => void
  on(event: string, handler: (data: Record<string, unknown>) => void): () => void
  startScan(): Promise<unknown>
  stopScan(): Promise<unknown>
  connect(device: Device): Promise<unknown>
  reconnect(device: Device): Promise<unknown>
  disconnect(): Promise<unknown>
  unbind(): Promise<unknown>
  getConnectionState(): Promise<number>
  setDataReporting(enabled: boolean): Promise<unknown>
  setMeasurement(kind: Measurement, enabled: boolean): Promise<unknown>
  setUserProfile(profile: UserProfile): Promise<unknown>
  setAutoMonitor(settings: AutoMonitor): Promise<unknown>
  findDevice(enabled?: boolean): Promise<unknown>
  requestAlarms(): Promise<unknown>
  setAlarm(alarm: Alarm): Promise<unknown>
  setWorkout(workout: Workout): Promise<unknown>
  setSedentaryReminder(reminder: ReminderWindow & { repeat: number }): Promise<unknown>
  setDrinkReminder(reminder: ReminderWindow & { interval: 0 | 1 | 2 | 3 }): Promise<unknown>
  setMedicationReminder(reminder: MedicationReminder): Promise<unknown>
  setCameraEnabled(enabled: boolean): Promise<unknown>
  startOta(options: OtaOptions): Promise<unknown>
  command(method: string, params?: Record<string, unknown>): Promise<unknown>
}
export const coolwear: Coolwear
