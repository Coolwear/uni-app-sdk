import { nativeChannel } from '../common/runtime.js'

/** 设置闹钟手势和提醒行为。 */
export default function f2s_alarm_setting(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_alarm_setting', params)
}
