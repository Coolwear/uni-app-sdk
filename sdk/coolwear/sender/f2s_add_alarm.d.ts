import type { CommandSender } from './types.js'

/** 保留旧版调用入口。3.0.0 的 Android 和 iOS 原生 SDK 均返回 UNSUPPORTED_METHOD。 */
declare const f2s_add_alarm: CommandSender<'f2s_add_alarm'>
export default f2s_add_alarm
