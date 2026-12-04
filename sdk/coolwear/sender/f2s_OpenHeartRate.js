import { nativeChannel } from '../common/runtime.js'

/** 用 open 启停心率测量，样本通过 s2f_HeartRateData 上报。 */
export default function f2s_OpenHeartRate(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_OpenHeartRate', params)
}
