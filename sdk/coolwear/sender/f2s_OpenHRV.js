import { nativeChannel } from '../common/runtime.js'

/** 启动或停止原生库的 HRV 测量。 */
export default function f2s_OpenHRV(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_OpenHRV', params)
}
