import { nativeChannel } from '../common/runtime.js'

/** 按 idx 添加或更新一条设备闹钟。 */
export default function f2s_add_alarm(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_add_alarm', params)
}
