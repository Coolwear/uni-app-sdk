import type { CommandSender } from './types.js'

/** 请求闹钟。Android 通过 s2f_AlarmData 上报，iOS 通过 s2f_AlarmDataList 上报。 */
declare const f2s_req_alarm_data: CommandSender<'f2s_req_alarm_data'>
export default f2s_req_alarm_data
