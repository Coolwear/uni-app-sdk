<template>
  <view class="page">
    <view class="card">
      <text class="heading">我的蓝牙设备</text>
      <text v-if="current || saved" class="note">{{ deviceName(current || saved) }}</text>
      <text class="detail">{{ current ? '已连接' : saved ? '上次连接的设备' : '尚未保存设备' }}</text>
      <text v-if="current || saved" class="detail" selectable>{{ address(current || saved) }}</text>
      <button v-if="current" :disabled="busy" @click="debug">进入设备调试</button>
      <button v-if="!current && saved" :disabled="busy" @click="reconnect">重新连接</button>
      <button v-if="!current" :disabled="busy" @click="scan">扫描附近设备</button>
      <button v-if="current || saved" :disabled="busy" @click="forget">解除设备绑定</button>
    </view>
    <text v-if="busy" class="note">处理中…</text>
    <text v-if="error" class="error" selectable>{{ error }}</text>
  </view>
</template>

<script>
import { invokeMethod, on } from '../../sdk/coolwear/index.js'
import { address, confirm, connectDevice, deviceName, errorText, navigate, session } from './demo.js'

export default {
  data() { return { visible: false, busy: false, current: null, saved: null, error: '' } },
  onLoad() {
    this.offEvents = [on('s2f_ConnectBle', this.refresh), on('s2f_ConnectState', this.refresh)]
  },
  onShow() { this.visible = true; this.refresh() },
  onHide() { this.visible = false },
  onUnload() {
    this.visible = false
    this.offEvents.forEach(off => off())
  },
  methods: {
    address, deviceName,
    refresh() {
      this.current = session.device
      const record = uni.getStorageSync('lastConnectedDevice')
      const saved = record?.nativeDevice || record
      this.saved = address(saved) ? saved : null
    },
    async run(action) {
      if (this.busy) return
      this.busy = true
      this.error = ''
      try { await action() } catch (err) { this.error = errorText(err) }
      finally { this.busy = false; if (this.visible) this.refresh() }
    },
    scan() { return this.run(() => navigate('navigateTo', '/pages/index/scan')) },
    debug() { return this.run(() => navigate('navigateTo', '/pages/index/connect')) },
    reconnect() {
      const saved = this.saved
      return this.run(async () => {
        await invokeMethod('f2s_OpenBle')
        if (!this.visible) return
        const ready = await connectDevice(saved, true)
        uni.setStorageSync('lastConnectedDevice', ready)
        if (this.visible) await navigate('navigateTo', '/pages/index/connect')
      })
    },
    forget() {
      const target = this.current || this.saved
      return this.run(async () => {
        if (!await confirm('解除设备绑定', '连接 ' + deviceName(target) + '，执行解绑并移除本机记录？')) return
        await invokeMethod('f2s_OpenBle')
        if (!this.visible) return
        await connectDevice(target, true)
        if (!this.visible) return
        await invokeMethod('f2s_UnbindBle')
        uni.removeStorageSync('lastConnectedDevice')
      })
    }
  }
}
</script>

<style scoped>
@import './demo.css';
</style>
