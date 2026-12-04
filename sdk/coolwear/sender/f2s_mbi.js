import { argument, byte, optionsObject } from '../common/arguments.js'
import { nativeChannel } from '../common/runtime.js'

export function toProfileParams(options) {
  const { sex, age, height, weight, userId = 0 } = optionsObject(options)
  argument(sex === 0 || sex === 1, 'sex 应为 0 或 1')
  argument(byte(age) && byte(height, 1) && byte(weight, 1), '年龄、身高(cm)和体重(kg)应为有效整数')
  argument(Number.isInteger(userId) && userId >= 0 && userId <= 0xffffffff, 'userId 应为 32 位无符号整数')
  return { sex, age, height, weight, userId }
}

/** 将用户资料同步到设备，身高以厘米计，体重以千克计。 */
export default function f2s_mbi(params = {}, send = nativeChannel.invokeMethod) {
  return send('f2s_mbi', params)
}
