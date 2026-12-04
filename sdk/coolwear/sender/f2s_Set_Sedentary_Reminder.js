import { nativeChannel } from '../common/runtime.js'

/** 设置久坐提醒的时间段、重复星期和开关。 */
export default function f2s_Set_Sedentary_Reminder(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_Set_Sedentary_Reminder', params)
}
