import { nativeChannel } from '../common/runtime.js'

/** 发起设备配对。 */
export default function f2s_CreateBond(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_CreateBond', params)
}
