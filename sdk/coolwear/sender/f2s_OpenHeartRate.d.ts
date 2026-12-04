import type { CommandSender } from './types.js'

/** 用 open 启停心率测量，样本通过 s2f_HeartRateData 上报。 */
declare const f2s_OpenHeartRate: CommandSender<'f2s_OpenHeartRate'>
export default f2s_OpenHeartRate
