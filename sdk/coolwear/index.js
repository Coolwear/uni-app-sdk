import { bindClient } from './client.js'
import { nativeChannel, nativeReceiver } from './common/runtime.js'
export { Events, ConnectionState } from './receiver/events.js'
export { CoolwearError } from './common/errors.js'

export const coolwear = bindClient(nativeChannel, nativeReceiver)

export const invokeMethod = coolwear.invokeMethod
export const on = coolwear.onNative
export const bridgeChannel = Object.freeze({ invokeMethod, on })
