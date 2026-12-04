import type { UserProfile } from '../index.js'
import type { CommandSender } from './types.js'

export function toProfileParams(options: UserProfile): Required<UserProfile>

/** 将用户资料同步到设备，身高以厘米计，体重以千克计。 */
declare const f2s_mbi: CommandSender<'f2s_mbi'>
export default f2s_mbi
