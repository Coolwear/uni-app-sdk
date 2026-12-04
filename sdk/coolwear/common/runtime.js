import { createReceiver } from '../receiver/listeners.js'
import { createChannel } from './channel.js'
import { requestAndroidPermissions } from './permissions.js'

// Only the first native call loads the plugin and installs the BLE subscription.
export const nativeReceiver = createReceiver()
export const nativeChannel = createChannel(
  () => typeof uni !== 'undefined' && typeof uni.requireNativePlugin === 'function'
    ? uni.requireNativePlugin('Coolwear-Ble') : null,
  () => requestAndroidPermissions(typeof plus === 'undefined' ? null : plus),
  nativeReceiver.emit
)
