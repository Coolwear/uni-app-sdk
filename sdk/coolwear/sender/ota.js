import { toOtaParams } from './f2s_startOta.js'

export function createOtaSender(command) {
  return {
    async startOta(options) { return command('f2s_startOta', toOtaParams(options)) }
  }
}
