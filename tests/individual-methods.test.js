import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createClient } from '../sdk/coolwear/client.js'
import * as sdk from '../sdk/coolwear/index.js'

test('each declared method and event has a directly importable module on the shared channel', async () => {
  const base = new URL('../sdk/coolwear/', import.meta.url)
  const types = readFileSync(new URL('index.d.ts', base), 'utf8')
  const names = prefix => [...types.matchAll(new RegExp('^  (' + prefix + '_\\w+):', 'gm'))].map(m => m[1]).sort()
  const methods = names('f2s')
  const events = names('s2f')
  const modules = (dir, prefix) => readdirSync(new URL(dir + '/', base))
    .filter(name => name.startsWith(prefix) && name.endsWith('.js')).map(name => name.slice(0, -3)).sort()
  assert.deepEqual(modules('sender', 'f2s_'), methods)
  assert.deepEqual(modules('receiver', 's2f_'), events)

  const calls = [], subscriptions = []
  globalThis.uni = { requireNativePlugin: () => ({
    execute(request, cb) { calls.push(request); cb({ ok: true, data: request.method }) },
    subscribe(_, cb) { subscriptions.push(cb) }
  }) }
  try {
    for (const method of methods) {
      const { default: send } = await import(new URL('sender/' + method + '.js', base))
      const params = { marker: method }
      assert.equal(await send(params), method)
      assert.deepEqual(calls.at(-1), { method, params })
    }
    for (const event of events) {
      const { default: listen } = await import(new URL('receiver/' + event + '.js', base))
      const raw = [], direct = [], data = { marker: event }
      const offDirect = listen(value => direct.push(value))
      const offRaw = sdk.on(event, value => raw.push(value))
      assert.equal(subscriptions.length, 1)
      subscriptions[0]({ event, data })
      offDirect()
      subscriptions[0]({ event, data })
      offRaw()
      assert.deepEqual(raw, [data, data])
      assert.deepEqual(direct, [data])
    }
  } finally {
    delete globalThis.uni
  }
})

test('injected clients keep their own sender channel and receiver subscriptions', async () => {
  const callbacks = [], calls = []
  const client = createClient(() => ({
    execute(request, cb) { calls.push(request.method); cb({ ok: true, data: 4 }) },
    subscribe(_, cb) { callbacks.push(cb) }
  }), async () => {})
  const values = []
  const off = client.onNative('s2f_BatteryInfo', data => values.push(data.battery))
  await client.initialize()
  await client.setMeasurement('hrv', true)
  assert.equal(await client.invokeMethod('f2s_ConnectState'), 4)
  callbacks[0]({ event: 's2f_BatteryInfo', data: { battery: 70 } })
  off()
  assert.deepEqual(values, [70])
  assert.deepEqual(calls, ['f2s_OpenBle', 'f2s_OpenStress', 'f2s_ConnectState'])
  assert.equal(callbacks.length, 1)
  // Customer firmware can extend the raw Flutter channel ahead of the public registry.
  await client.invokeMethod('f2s_CustomSetting', { enabled: true })
  assert.equal(calls.at(-1), 'f2s_CustomSetting')
  const extra = []
  client.onNative('s2f_CustomSetting', data => extra.push(data))
  callbacks[0]({ event: 's2f_CustomSetting', data: 1 })
  assert.deepEqual(extra, [1])
  assert.throws(() => client.onNative('constructor', () => {}), { code: 'INVALID_ARGUMENT' })
})
