import { argument, byte, optionsObject } from '../common/arguments.js'
import { nativeChannel } from '../common/runtime.js'

export function toAutoMonitorParams(options) {
  const { autoHrOpen, autoSpo2Open, timeInterval } = optionsObject(options)
  argument(typeof autoHrOpen === 'boolean' && typeof autoSpo2Open === 'boolean' && byte(timeInterval, 1),
    '请提供自动心率、血氧开关及分钟间隔')
  return { autoHrOpen, autoSpo2Open, timeInterval }
}

/** 设置自动心率、血氧开关和以分钟计的采样间隔。 */
export default function f2s_AutoMonitor(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_AutoMonitor', params)
}
