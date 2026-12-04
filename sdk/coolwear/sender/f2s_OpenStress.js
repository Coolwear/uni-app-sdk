import { nativeChannel } from '../common/runtime.js'

/** 用 open 启停 HRV / 压力测量，样本通过 s2f_HrvStressData 上报。 */
export default function f2s_OpenStress(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_OpenStress', params)
}
