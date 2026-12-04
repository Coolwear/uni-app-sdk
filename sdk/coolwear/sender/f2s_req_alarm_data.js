import { nativeChannel } from '../common/runtime.js'

/** 请求闹钟。Android 通过 s2f_AlarmData 上报，iOS 通过 s2f_AlarmDataList 上报。 */
export default function f2s_req_alarm_data(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_req_alarm_data', params)
}
