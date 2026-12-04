import type { NativeMethods } from '../index.js'
import type { CommandSender } from './types.js'

export function toCameraParams(enabled: boolean): NativeMethods['f2s_take_photo']

/** 通过 isOpen 设置设备拍照模式，拍摄动作通过 s2f_TakePhoto 上报。 */
declare const f2s_take_photo: CommandSender<'f2s_take_photo'>
export default f2s_take_photo
