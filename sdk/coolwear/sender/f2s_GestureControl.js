import { nativeChannel } from '../common/runtime.js'

/** 按 controlType 设置设备手势功能。 */
export default function f2s_GestureControl(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_GestureControl', params)
}
