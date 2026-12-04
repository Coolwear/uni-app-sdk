import { nativeChannel } from '../common/runtime.js'

/** 按保存的设备地址或 iOS 外设 UUID 重连。 */
export default function f2s_ReconnectBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_ReconnectBle', params)
}
