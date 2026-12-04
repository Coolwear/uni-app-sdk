import { nativeChannel } from '../common/runtime.js'

/** 断开当前设备，保留绑定信息。 */
export default function f2s_DisConnectBle(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_DisConnectBle', params)
}
