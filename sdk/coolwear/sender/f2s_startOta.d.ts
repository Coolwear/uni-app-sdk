import type { OtaOptions } from '../index.js'
import type { CommandSender } from './types.js'

export function toOtaParams(options: OtaOptions): OtaOptions

/** 使用本地固件文件发起 OTA，进度通过 s2f_OtaProgress 上报。 */
declare const f2s_startOta: CommandSender<'f2s_startOta'>
export default f2s_startOta
