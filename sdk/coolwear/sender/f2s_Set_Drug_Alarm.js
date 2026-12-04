import { nativeChannel } from '../common/runtime.js'

/** 设置用药提醒的开始日期、持续天数和每日时刻。 */
export default function f2s_Set_Drug_Alarm(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_Set_Drug_Alarm', params)
}
