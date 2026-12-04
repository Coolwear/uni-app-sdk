import { nativeChannel } from '../common/runtime.js'

/** 停止本轮蓝牙扫描。 */
export default function f2s_StopScanBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_StopScanBle', params)
}
