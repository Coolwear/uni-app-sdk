import { nativeChannel } from '../common/runtime.js'

/** 读取蓝牙连接状态，返回状态码。 */
export default function f2s_ConnectState(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_ConnectState', params)
}
