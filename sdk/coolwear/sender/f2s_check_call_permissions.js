import { nativeChannel } from '../common/runtime.js'

/** 检查或申请 Android 来电提醒权限，返回布尔值。 */
export default function f2s_check_call_permissions(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_check_call_permissions', params)
}
