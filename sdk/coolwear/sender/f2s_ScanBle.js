import { nativeChannel } from '../common/runtime.js'

/** 开始扫描，发现的设备通过 s2f_ScanBle 上报。 */
export default function f2s_ScanBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_ScanBle', params)
}
