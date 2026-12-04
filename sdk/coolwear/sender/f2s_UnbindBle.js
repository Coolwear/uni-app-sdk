import { nativeChannel } from '../common/runtime.js'

/** 解除当前设备绑定。 */
export default function f2s_UnbindBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_UnbindBle', params)
}
