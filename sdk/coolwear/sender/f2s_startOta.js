import { argument, optionsObject } from '../common/arguments.js'
import { nativeChannel } from '../common/runtime.js'

export function toOtaParams(options) {
  const { filePath, newVersion, oldVersion } = optionsObject(options)
  argument([filePath, newVersion, oldVersion].every(s => typeof s === 'string' && s.trim()),
    '请提供本地固件路径、目标版本和当前版本')
  return { filePath, newVersion, oldVersion }
}

/** 使用本地固件文件发起 OTA，进度通过 s2f_OtaProgress 上报。 */
export default function f2s_startOta(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_startOta', params)
}
