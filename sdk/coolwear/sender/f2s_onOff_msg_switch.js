import { nativeChannel } from '../common/runtime.js'

/** 通过 isOpen 设置消息提醒。 */
export default function f2s_onOff_msg_switch(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_onOff_msg_switch', params)
}
