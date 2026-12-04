import { nativeReceiver } from '../common/runtime.js'

export default function s2f_AlarmReminderData(handler, subscribe = nativeReceiver.onNative) {
  return subscribe('s2f_AlarmReminderData', handler)
}
