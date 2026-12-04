import { argument } from '../common/arguments.js'
import { nativeChannel } from '../common/runtime.js'

/** 扫描结果转为连接或重连时使用的同一组设备参数。 */
export function toConnectionParams(device) {
  const mac = device && (device.uuidString || device.deviceMac)
  argument(typeof mac === 'string' && mac.trim().length > 0, '请传入扫描事件中的设备对象')
  return {
    mac, devName: device.deviceName || '', name: device.deviceName || '',
    deviceType: device.deviceType ?? -1, customerId: device.deviceId || ''
  }
}

/** 连接扫描到的设备。mac 在 Android 传设备地址，在 iOS 传外设 UUID。 */
export default function f2s_ConnectBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_ConnectBle', params)
}
