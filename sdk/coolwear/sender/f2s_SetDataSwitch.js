import { nativeChannel } from '../common/runtime.js'

/** 用 open 开关历史数据上报（1 开启，0 暂停）。 */
export default function f2s_SetDataSwitch(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_SetDataSwitch', params)
}
