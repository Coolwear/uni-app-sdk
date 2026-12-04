import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '../sdk/coolwear/client.js'
import * as sdk from '../sdk/coolwear/index.js'

function fixture() {
  const calls = [], permissions = [], subscriptions = []
  const plugin = {
    subscribe(_, callback) { subscriptions.push(callback) },
    execute(request, callback) {
      calls.push(request)
      const queries = { f2s_ConnectState: 4, f2s_isNotificationListenerEnabled: false }
      if (request.method === 'f2s_OpenBp') callback({ ok: false, code: 'UNSUPPORTED_METHOD', message: 'Unsupported' })
      else callback({ ok: true, data: queries[request.method] ?? 'success' })
    }
  }
  return { client: createClient(() => plugin, async () => { permissions.push('bluetooth') }), calls, plugin, permissions, subscriptions }
}

test('public channel exposes Flutter invokeMethod and raw event subscriptions', () => {
  assert.equal(typeof sdk.invokeMethod, 'function')
  assert.equal(sdk.bridgeChannel.invokeMethod, sdk.invokeMethod)
  assert.equal(sdk.bridgeChannel.on, sdk.on)
})

test('native names, argument keys, booleans and return values round-trip unchanged', async () => {
  const { client, calls } = fixture()
  assert.equal(await client.invokeMethod('f2s_OpenBle'), 'success')
  const settings = { gestureSwitch: true, action: 1, callFlag: false, alarmFlag: true }
  assert.equal(await client.invokeMethod('f2s_alarm_setting', settings), 'success')
  assert.deepEqual(calls.at(-1), { method: 'f2s_alarm_setting', params: settings })
  assert.equal(await client.invokeMethod('f2s_ConnectState'), 4)
  await assert.rejects(client.invokeMethod('f2s_OpenBp'), { code: 'UNSUPPORTED_METHOD' })
  await assert.rejects(client.invokeMethod(5, {}), { code: 'INVALID_ARGUMENT' })
})

test('Android notification access is independent of opening Bluetooth', async () => {
  const { client, calls, permissions } = fixture()
  assert.equal(await client.invokeMethod('f2s_isNotificationListenerEnabled'), false)
  assert.deepEqual(permissions, [])
  assert.deepEqual(calls.map(c => c.method), ['f2s_isNotificationListenerEnabled'])
})

test('raw Android alarm callbacks keep the native name and payload, without an extra iOS list event', async () => {
  const { client, subscriptions } = fixture()
  const items = [], lists = []
  const off = client.onNative('s2f_AlarmData', data => items.push(data))
  client.onNative('s2f_AlarmDataList', data => lists.push(data))
  await client.invokeMethod('f2s_OpenBle')
  const alarm = { idx: 3, tag: '闹钟' }
  subscriptions[0]({ event: 's2f_AlarmData', data: alarm })
  assert.deepEqual(items, [alarm])
  assert.deepEqual(lists, [])
  off()
  subscriptions[0]({ event: 's2f_AlarmData', data: alarm })
  subscriptions[0]({ event: 's2f_AlarmDataList', data: { alarms: [alarm] } })
  assert.deepEqual(items, [alarm])
  assert.deepEqual(lists, [{ alarms: [alarm] }])
})

test('open, close and reopen retain order and a single native subscription', async () => {
  const { client, calls, subscriptions } = fixture()
  await Promise.all([client.invokeMethod('f2s_OpenBle'), client.invokeMethod('f2s_CloseBle'), client.invokeMethod('f2s_OpenBle')])
  await client.invokeMethod('f2s_ScanBle')
  assert.deepEqual(calls.map(c => c.method), ['f2s_OpenBle', 'f2s_CloseBle', 'f2s_OpenBle', 'f2s_ScanBle'])
  assert.equal(subscriptions.length, 1)
  await client.invokeMethod('f2s_CloseBle')
  await assert.rejects(client.startScan(), { code: 'NOT_INITIALIZED' })
})

test('a scan after a queued close and reopen runs on the new session', async () => {
  const { client, calls } = fixture()
  await client.invokeMethod('f2s_OpenBle')
  await Promise.all([client.invokeMethod('f2s_CloseBle'), client.invokeMethod('f2s_OpenBle'), client.invokeMethod('f2s_ScanBle')])
  assert.deepEqual(calls.map(c => c.method), ['f2s_OpenBle', 'f2s_CloseBle', 'f2s_OpenBle', 'f2s_ScanBle'])
})

test('the demo releases a pending first connection when iOS reports idle before binding', async () => {
  const { plugin, subscriptions } = fixture()
  globalThis.uni = { requireNativePlugin: () => plugin }
  const { connectDevice, cancelConnect } = await import('../pages/index/demo.js')
  const device = { uuidString: 'FF552CD6-6835-41AD-B1BA-8A99DE0FC333' }
  let timer
  try {
    await sdk.invokeMethod('f2s_OpenBle')
    const pending = connectDevice(device)
    subscriptions[0]({ event: 's2f_ConnectState', data: { state: 0 } })
    await assert.rejects(Promise.race([pending, new Promise(resolve => { timer = setTimeout(resolve, 150) })]),
      /设备在就绪前断开/)
    const retry = connectDevice(device)
    subscriptions[0]({ event: 's2f_ConnectBle', data: device })
    assert.deepEqual(await retry, device)
  } finally {
    clearTimeout(timer)
    await cancelConnect(device.uuidString)
    delete globalThis.uni
  }
})
