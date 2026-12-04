import { CoolwearError } from './errors.js'

export function argument(condition, message) {
  if (!condition) throw new CoolwearError('INVALID_ARGUMENT', message)
}

export function flag(value) {
  argument(typeof value === 'boolean', '开关参数应为 true 或 false')
  return value ? 1 : 0
}

export function byte(value, min = 0) {
  return Number.isInteger(value) && value >= min && value <= 255
}

export function optionsObject(value) {
  argument(value && typeof value === 'object' && !Array.isArray(value), '命令参数应为对象')
  return value
}
