import { bridgeChannel, invokeMethod, on } from '../../sdk/coolwear/index.js'
import connect from '../../sdk/coolwear/sender/f2s_ConnectBle.js'
import getState from '../../sdk/coolwear/sender/f2s_ConnectState.js'
import onBattery from '../../sdk/coolwear/receiver/s2f_BatteryInfo.js'

async function customer(deviceMac: string) {
  const state: number = await bridgeChannel.invokeMethod('f2s_ConnectState')
  const directState: number = await getState()
  await connect({ mac: deviceMac })
  const off = onBattery(data => data.battery.toFixed())
  off()
  // @ts-expect-error 单命令连接入口也要求 mac
  connect()
  // @ts-expect-error 电量上报没有 resultData
  onBattery(data => data.resultData)
  const enabled: boolean = await invokeMethod('f2s_isNotificationListenerEnabled')
  await invokeMethod('f2s_ConnectBle', { mac: deviceMac, devName: 'Ring', deviceType: null })
  await invokeMethod('f2s_DisConnectBle', { mac: deviceMac })
  await invokeMethod('f2s_OpenHeartRate', { open: 1 })
  await invokeMethod('f2s_alarm_setting', { gestureSwitch: true, action: 1, callFlag: false, alarmFlag: true })
  on('s2f_AlarmData', item => item.idx.toFixed())
  on('s2f_AlarmDataList', data => data.alarms.forEach(item => item.tag.toUpperCase()))
  on('s2f_HeartRateData', data => data.resultData.forEach(sample => sample.value.toFixed()))
  // @ts-expect-error 打开手动测量需要 open
  invokeMethod('f2s_OpenO2')
  // @ts-expect-error Flutter 断开参数名为 mac
  invokeMethod('f2s_DisConnectBle', { deviceId: deviceMac })
  // @ts-expect-error 使用大小写匹配的原生事件
  on('s2f_heartRateData', () => {})
  // @ts-expect-error 命令名为字符串
  invokeMethod(5)
  return { state, directState, enabled }
}
