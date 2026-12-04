import { nativeChannel } from '../common/runtime.js'

/** 查询 Android 通知使用权，返回布尔值。 */
export default function f2s_isNotificationListenerEnabled(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_isNotificationListenerEnabled', params)
}
