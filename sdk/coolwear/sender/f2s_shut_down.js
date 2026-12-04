import { nativeChannel } from '../common/runtime.js'

/** 向已连接设备发送关机指令。 */
export default function f2s_shut_down(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_shut_down', params)
}
