import { nativeChannel } from '../common/runtime.js'

/** Flutter 预留的血压接口，当前双端返回 UNSUPPORTED_METHOD。 */
export default function f2s_OpenBp(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_OpenBp', params)
}
