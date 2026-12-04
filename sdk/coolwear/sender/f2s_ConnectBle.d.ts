import type { Device } from '../index.js'
import type { CommandSender } from './types.js'

export function toConnectionParams(device: Device): {
  mac: string; devName: string; name: string; deviceType: number; customerId: string | number
}

/** 连接扫描到的设备。mac 在 Android 传设备地址，在 iOS 传外设 UUID。 */
declare const f2s_ConnectBle: CommandSender<'f2s_ConnectBle'>
export default f2s_ConnectBle
