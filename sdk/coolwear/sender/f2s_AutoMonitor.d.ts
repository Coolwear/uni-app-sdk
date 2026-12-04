import type { AutoMonitor } from '../index.js'
import type { CommandSender } from './types.js'

export function toAutoMonitorParams(options: AutoMonitor): AutoMonitor

/** 设置自动心率、血氧开关和以分钟计的采样间隔。 */
declare const f2s_AutoMonitor: CommandSender<'f2s_AutoMonitor'>
export default f2s_AutoMonitor
