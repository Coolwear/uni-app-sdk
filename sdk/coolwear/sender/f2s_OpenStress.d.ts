import type { CommandSender } from './types.js'

/** 用 open 启停压力或设备自定义测量，样本通过 s2f_HrvStressData 上报。 */
declare const f2s_OpenStress: CommandSender<'f2s_OpenStress'>
export default f2s_OpenStress
