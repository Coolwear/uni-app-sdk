import { nativeChannel } from '../common/runtime.js'

/** 打开蓝牙会话并申请平台所需权限。 */
export default function f2s_OpenBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_OpenBle', params)
}
