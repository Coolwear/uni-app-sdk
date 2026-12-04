import { nativeChannel } from '../common/runtime.js'

/** 打开 Android 通知使用权设置页。 */
export default function f2s_openNotificationListenerSettings(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_openNotificationListenerSettings', params)
}
