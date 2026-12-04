import { flag } from '../common/arguments.js'
import { toProfileParams } from './f2s_mbi.js'
import { toCameraParams } from './f2s_take_photo.js'

export function createDeviceSender(command) {
  return {
    async setUserProfile(options) { return command('f2s_mbi', toProfileParams(options)) },
    async findDevice(enabled = true) { return command('f2s_FindDevice', { open: flag(enabled) }) },
    async setCameraEnabled(enabled) { return command('f2s_take_photo', toCameraParams(enabled)) }
  }
}
