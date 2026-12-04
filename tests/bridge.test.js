import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '../sdk/coolwear/client.js'
import { CoolwearError } from '../sdk/coolwear/errors.js'
import { Events } from '../sdk/coolwear/events.js'
import { requestAndroidPermissions } from '../sdk/coolwear/permissions.js'

function fixture() {
  const calls = []
  const subscriptions = []
  const plugin = {
    subscribe(_, cb) { subscriptions.push(cb) },
    unsubscribe(_, cb) { cb({ ok: true }) },
    execute(request, cb) {
      calls.push(request)
      cb({ ok: true, data: request.method === 'f2s_ConnectState' ? 4 : null })
    }
  }
  return { client: createClient(() => plugin, async () => {}), plugin, calls, subscriptions }
}

test('initialization is shared, and scan is a separate native command', async () => {
  const { client, calls, subscriptions } = fixture()
  await Promise.all([client.initialize(), client.initialize()])
  await client.startScan()
  assert.deepEqual(calls.map(c => c.method), ['f2s_OpenBle', 'f2s_ScanBle'])
  assert.equal(subscriptions.length, 1)
  assert.equal(await client.getConnectionState(), 4)
})

test('connect uses the peripheral UUID on iOS and the MAC on Android', async () => {
  const { client, calls } = fixture()
  await client.initialize()
  const scan = { deviceMac: 'AA:BB:CC:DD:EE:FF', deviceId: '855', deviceName: 'Ring', deviceType: 2 }
  await client.connect(scan)
  await client.reconnect({ ...scan, uuidString: 'peripheral-uuid' })
  assert.equal(calls[1].params.mac, scan.deviceMac)
  assert.equal(calls[2].params.mac, 'peripheral-uuid')
  await assert.rejects(client.connect({ deviceId: '855' }), { code: 'INVALID_ARGUMENT' })
})

test('opening a second page keeps commands on the existing session available', async () => {
  const { client, plugin } = fixture()
  await client.initialize()
  let resolveOpen
  plugin.execute = (request, cb) => {
    if (request.method === 'f2s_OpenBle') resolveOpen = () => cb({ ok: true })
    else cb({ ok: true, data: 4 })
  }
  const reopening = client.initialize()
  assert.equal(await client.getConnectionState(), 4)
  resolveOpen()
  await reopening
})

test('listeners share one native subscription and can independently unsubscribe', async () => {
  const { client, subscriptions } = fixture()
  const received = []
  const off = client.on(Events.battery, data => received.push(data.battery))
  client.on(Events.battery, data => received.push(-data.battery))
  await client.initialize()
  const message = { event: Events.battery, data: { battery: 82 } }
  subscriptions[0](message)
  off()
  subscriptions[0](message)
  assert.deepEqual(received, [82, -82, -82])
})

test('missing module, pre-initialization and rejected native calls give actionable errors', async () => {
  const { client, plugin } = fixture()
  await assert.rejects(client.startScan(), { code: 'NOT_INITIALIZED' })
  await assert.rejects(createClient(() => ({}), async () => {}).initialize(), { code: 'PLUGIN_UNAVAILABLE' })
  plugin.execute = (_, cb) => cb({ ok: false, code: 'BLUETOOTH_DISABLED', message: '请打开蓝牙' })
  await assert.rejects(client.initialize(), { code: 'BLUETOOTH_DISABLED', message: '请打开蓝牙' })
  plugin.execute = (_, cb) => cb({ ok: true, data: 1 })
  await client.initialize()
})

test('switch and measurement APIs map to native commands without coercing invalid inputs', async () => {
  const { client, calls } = fixture()
  await client.initialize()
  await client.setDataReporting(false)
  await client.setMeasurement('spo2', true)
  assert.deepEqual(calls.slice(1), [
    { method: 'f2s_SetDataSwitch', params: { open: 0 } },
    { method: 'f2s_OpenO2', params: { open: 1 } }
  ])
  await assert.rejects(client.setMeasurement('bp', true), { code: 'INVALID_ARGUMENT' })
  await assert.rejects(client.setDataReporting('false'), { code: 'INVALID_ARGUMENT' })
})

test('HRV and stress select their own native measurement commands', async () => {
  const { client, calls } = fixture()
  await client.initialize()
  await client.setMeasurement('hrv', true)
  await client.setMeasurement('hrv', false)
  await client.setMeasurement('stress', true)
  assert.deepEqual(calls.slice(1), [
    { method: 'f2s_OpenHRV', params: { open: 1 } },
    { method: 'f2s_OpenHRV', params: { open: 0 } },
    { method: 'f2s_OpenStress', params: { open: 1 } }
  ])
})

test('Android runtime permissions follow the device API level and report permanent denial', async () => {
  const requests = []
  let deniedAlways = []
  const android = {
    importClass: () => ({ SDK_INT: 31 }),
    requestPermissions(names, success) { requests.push(names); success({ deniedAlways, deniedPresent: [] }) }
  }
  await requestAndroidPermissions({ os: { name: 'Android' }, android })
  assert.deepEqual(requests[0], ['android.permission.BLUETOOTH_SCAN', 'android.permission.BLUETOOTH_CONNECT'])
  android.importClass = () => ({ SDK_INT: 30 })
  deniedAlways = ['android.permission.ACCESS_FINE_LOCATION']
  await assert.rejects(requestAndroidPermissions({ os: { name: 'Android' }, android }), {
    code: 'PERMISSION_DENIED', deniedAlways
  })
  assert.deepEqual(requests[1], deniedAlways)
  await requestAndroidPermissions({ os: { name: 'iOS' } })
})

test('customers receive alarm batches from the Android item and iOS list events', async () => {
  const { client, subscriptions, calls } = fixture()
  const batches = []
  client.on(Events.alarms, ({ alarms }) => batches.push(alarms))
  await client.initialize()
  await client.requestAlarms()
  subscriptions[0]({ event: 's2f_AlarmData', data: { idx: 1 } })
  subscriptions[0]({ event: 's2f_AlarmDataList', data: { alarms: [{ idx: 2 }] } })
  assert.deepEqual(batches, [[{ idx: 1 }], [{ idx: 2 }]])
  assert.equal(calls.at(-1).method, 'f2s_req_alarm_data')
})

test('profile retains the unsigned 32-bit device user identifier', async () => {
  const { client, calls } = fixture()
  await client.initialize()
  const profile = { userId: 0xffffffff, sex: 1, age: 30, height: 165, weight: 60 }
  await client.setUserProfile(profile)
  assert.deepEqual(calls.at(-1).params, profile)
})

test('workout, reminders, camera and OTA use the native parameter names', async () => {
  const { client, calls } = fixture()
  await client.initialize()
  const workout = { sportType: 1, sportStatus: 6, time: 362, distance: 510 }
  const window = { switchFlag: 1, startHour: 9, startMin: 0, endHour: 17, endMin: 30 }
  const sedentary = { ...window, repeat: 0x3e }
  const drink = { ...window, interval: 2 }
  const medication = { switchFlag: 1, startDate: 1735689600, numDays: 7, clocks: [{ hour: 8, min: 30 }] }
  const ota = { filePath: '/cache/device.bin', oldVersion: '1.0', newVersion: '1.1' }
  await client.setWorkout(workout)
  await client.setSedentaryReminder(sedentary)
  await client.setDrinkReminder(drink)
  await client.setMedicationReminder(medication)
  await client.setCameraEnabled(false)
  await client.startOta(ota)
  await assert.rejects(client.startOta({ ...ota, filePath: '' }), { code: 'INVALID_ARGUMENT' })
  assert.deepEqual(calls.slice(1), [
    { method: 'f2s_app_sport_cmd', params: workout },
    { method: 'f2s_Set_Sedentary_Reminder', params: sedentary },
    { method: 'f2s_Set_Drink_Remind', params: drink },
    { method: 'f2s_Set_Drug_Alarm', params: medication },
    { method: 'f2s_take_photo', params: { isOpen: false } },
    { method: 'f2s_startOta', params: ota }
  ])
})

test('channels and convenience senders share a public session and independently removable event listeners', async () => {
  const { coolwear, bridgeChannel } = await import('../sdk/coolwear/index.js')
  const received = []
  const raw = []
  const calls = []
  const subscriptions = []
  globalThis.uni = {
    requireNativePlugin(id) {
      assert.equal(id, 'Coolwear-Ble')
      return {
        subscribe(_, cb) { subscriptions.push(cb) },
        execute({ method }, cb) { calls.push(method); cb({ ok: true, data: null }) }
      }
    }
  }
  const detach = coolwear.on(Events.heartRate, data => received.push(data))
  const detachRaw = bridgeChannel.on(Events.heartRate, data => raw.push(data))
  try {
    await bridgeChannel.invokeMethod('f2s_OpenBle')
    await coolwear.startScan()
    await coolwear.connect({ deviceMac: '00:11:22:33:44:55' })
    await coolwear.setDataReporting(true)
    assert.deepEqual(received, [])
    const batch = { resultData: [{ startTime: 1720000000, value: 72, type: 1 }] }
    assert.equal(subscriptions.length, 1)
    const push = subscriptions[0]
    push({ event: Events.heartRate, data: batch })
    detachRaw()
    const nextBatch = { resultData: [{ startTime: 1720000005, value: 76, type: 1 }] }
    push({ event: Events.heartRate, data: nextBatch })
    assert.deepEqual(raw, [batch])
    assert.deepEqual(received, [batch, nextBatch])
    assert.deepEqual(calls, ['f2s_OpenBle', 'f2s_ScanBle', 'f2s_ConnectBle', 'f2s_SetDataSwitch'])
  } finally {
    detach()
    detachRaw()
    delete globalThis.uni
  }
})

test('customers can catch sender and subscription errors with the original error class', async () => {
  const sdk = await import('../sdk/coolwear/index.js')
  assert.equal(sdk.CoolwearError, CoolwearError)
  const { client } = fixture()
  assert.throws(() => client.onNative('invalid', () => {}), CoolwearError)
  await assert.rejects(client.setMeasurement('hrv', 'invalid'), CoolwearError)
})
