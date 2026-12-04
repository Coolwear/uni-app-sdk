import { nativeChannel } from '../common/runtime.js'

/** 关闭当前蓝牙会话。 */
export default function f2s_CloseBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_CloseBle', params)
}
