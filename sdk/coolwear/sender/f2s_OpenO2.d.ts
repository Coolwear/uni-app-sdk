import type { CommandSender } from './types.js'

/** 用 open 启停血氧测量，样本通过 s2f_O2Data 上报。 */
declare const f2s_OpenO2: CommandSender<'f2s_OpenO2'>
export default f2s_OpenO2
