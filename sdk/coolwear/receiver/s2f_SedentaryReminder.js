import { nativeReceiver } from '../common/runtime.js'

export default function s2f_SedentaryReminder(handler, subscribe = nativeReceiver.onNative) {
  return subscribe('s2f_SedentaryReminder', handler)
}
