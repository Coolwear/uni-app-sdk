import type { CommandSender } from './types.js'

/** 开始扫描，发现的设备通过 s2f_ScanBle 上报。 */
declare const f2s_ScanBle: CommandSender<'f2s_ScanBle'>
export default f2s_ScanBle
