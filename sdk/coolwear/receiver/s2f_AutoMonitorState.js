import { nativeReceiver } from '../common/runtime.js'

export default function s2f_AutoMonitorState(handler, subscribe = nativeReceiver.onNative) {
  return subscribe('s2f_AutoMonitorState', handler)
}
