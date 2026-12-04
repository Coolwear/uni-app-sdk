import { nativeChannel } from '../common/runtime.js'

/** 通过 open 启动或停止查找设备。 */
export default function f2s_FindDevice(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_FindDevice', params)
}
