import { argument } from '../common/arguments.js'
import { nativeChannel } from '../common/runtime.js'

export function toCameraParams(enabled) {
  argument(typeof enabled === 'boolean', 'enabled 应为 true 或 false')
  return { isOpen: enabled }
}

/** 通过 isOpen 设置设备拍照模式，拍摄动作通过 s2f_TakePhoto 上报。 */
export default function f2s_take_photo(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_take_photo', params)
}
