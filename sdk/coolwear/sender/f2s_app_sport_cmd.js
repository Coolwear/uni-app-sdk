import { nativeChannel } from '../common/runtime.js'

/** 向设备发送运动类型、状态、时长（秒）和距离（米）。 */
export default function f2s_app_sport_cmd(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_app_sport_cmd', params)
}
