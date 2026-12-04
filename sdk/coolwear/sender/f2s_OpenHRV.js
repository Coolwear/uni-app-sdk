import { nativeChannel } from '../common/runtime.js'

/** Android 的独立 HRV 命令。跨平台测量使用 f2s_OpenStress。 */
export default function f2s_OpenHRV(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_OpenHRV', params)
}
