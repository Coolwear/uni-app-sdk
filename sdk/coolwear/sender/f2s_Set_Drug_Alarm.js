import { nativeChannel } from '../common/runtime.js'

/** 保留旧版调用入口。3.0.0 的 Android 和 iOS 原生 SDK 均返回 UNSUPPORTED_METHOD。 */
export default function f2s_Set_Drug_Alarm(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_Set_Drug_Alarm', params)
}
