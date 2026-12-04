export const Events = Object.freeze({
  deviceFound: 's2f_ScanBle',
  scanEnded: 's2f_ScanEnd',
  connectionState: 's2f_ConnectState',
  connected: 's2f_ConnectBle',
  battery: 's2f_BatteryInfo',
  activity: 's2f_StepInfo',
  heartRate: 's2f_HeartRateData',
  spo2: 's2f_O2Data',
  hrvStress: 's2f_HrvStressData',
  sleep: 's2f_SleepData',
  temperature: 's2f_TemperatureData',
  measurementState: 's2f_DetectionStatus',
  autoMonitor: 's2f_AutoMonitorState',
  capabilities: 's2f_FunctionControlItems',
  gesture: 's2f_GestureControl',
  alarms: 's2f_AlarmDataList',
  alarmReminder: 's2f_AlarmReminderData',
  alarmSettings: 's2f_AlarmSettingData',
  sedentaryReminder: 's2f_SedentaryReminder',
  drinkReminder: 's2f_DrinkReminder',
  medicationReminder: 's2f_DrugReminder',
  camera: 's2f_TakePhoto',
  ota: 's2f_OtaProgress'
})

export const ConnectionState = Object.freeze({
  idle: 0, scanning: 1, scanned: 2, connecting: 3,
  connected: 4, disconnecting: 5, disconnected: 6
})
