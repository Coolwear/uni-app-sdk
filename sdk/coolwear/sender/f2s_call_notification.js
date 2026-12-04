import { nativeChannel } from '../common/runtime.js'

/** 通过 isOpen 设置来电提醒。 */
export default function f2s_call_notification(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_call_notification', params)
}
