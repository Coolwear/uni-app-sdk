import { createChannel } from './common/channel.js'
import { createReceiver } from './receiver/listeners.js'
import { senderCommands } from './sender/commands.js'
import { receiverSubscriptions } from './receiver/subscriptions.js'
import { createConnectionSender } from './sender/connection.js'
import { createDeviceSender } from './sender/device.js'
import { createMeasurementSender } from './sender/measurement.js'
import { createReminderSender } from './sender/reminders.js'
import { createOtaSender } from './sender/ota.js'

export function createClient(loadPlugin, permissions) {
  const receiver = createReceiver()
  return bindClient(createChannel(loadPlugin, permissions, receiver.emit), receiver)
}

export function bindClient(channel, receiver) {
  // Unlisted names still pass through to the original channel for native extensions.
  function dispatch(send, method, params) {
    const sender = typeof method === 'string' && senderCommands[method]
    return sender ? sender(params, send) : send(method, params)
  }
  const invokeMethod = (method, params) => dispatch(channel.invokeMethod, method, params)
  const command = (method, params) => dispatch(channel.command, method, params)
  function onNative(event, callback) {
    const subscribe = typeof event === 'string' && receiverSubscriptions[event]
    return subscribe ? subscribe(callback, receiver.onNative) : receiver.onNative(event, callback)
  }
  return {
    invokeMethod,
    command,
    async initialize() { await invokeMethod('f2s_OpenBle') },
    onNative,
    on: (event, callback) => receiver.on(event, callback, onNative),
    ...createConnectionSender(command),
    ...createDeviceSender(command),
    ...createMeasurementSender(command),
    ...createReminderSender(command),
    ...createOtaSender(command)
  }
}
