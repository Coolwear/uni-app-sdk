import { nativeChannel } from '../common/runtime.js'

/** 对指定 idx 的闹钟执行稍后提醒或停止操作。 */
export default function f2s_alarm_command(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_alarm_command', params)
}
