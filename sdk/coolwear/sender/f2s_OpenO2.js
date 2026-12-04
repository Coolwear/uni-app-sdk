import { nativeChannel } from '../common/runtime.js'

/** 用 open 启停血氧测量，样本通过 s2f_O2Data 上报。 */
export default function f2s_OpenO2(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_OpenO2', params)
}
