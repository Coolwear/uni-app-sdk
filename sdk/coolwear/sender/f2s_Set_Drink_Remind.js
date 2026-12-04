import { nativeChannel } from '../common/runtime.js'

/** 设置喝水提醒的时间段、间隔档位和开关。 */
export default function f2s_Set_Drink_Remind(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_Set_Drink_Remind', params)
}
