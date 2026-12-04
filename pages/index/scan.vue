<template>
  <view class="page">
    <view class="card">
      <text class="heading">附近设备</text>
      <text class="detail">{{ pendingId ? '正在连接设备…' : scanning ? '正在扫描…' : '扫描已停止' }}</text>
      <button v-if="scanning" :disabled="busy" @click="stop">停止扫描</button>
      <button v-else :disabled="busy" @click="start">重新扫描</button>
      <view v-for="info in devices" :key="address(info)" class="entry">
        <text>{{ deviceName(info) }}</text>
        <text class="detail" selectable>{{ address(info) }}</text>
        <text v-if="info.deviceRssi != null" class="detail">信号 {{ info.deviceRssi }} dBm</text>
        <button :disabled="busy" @click="connect(info)">连接</button>
      </view>
      <text v-if="!scanning && !busy && !devices.length" class="detail">未发现设备，请靠近戒指后重新扫描。</text>
    </view>
    <text v-if="error" class="error" selectable>{{ error }}</text>
  </view>
</template>

<script>
import { invokeMethod, on } from '../../sdk/coolwear/index.js'
import { address, cancelConnect, connectDevice, deviceName, errorText, navigate } from './demo.js'

let scanOwner = null

export default {
  data() { return { devices: [], busy: false, scanning: false, pendingId: '', epoch: 0, visible: false, error: '' } },
  onLoad() {
    this.offFound = on('s2f_ScanBle', info => {
      if (!this.visible || !this.scanning) return
      const id = address(info).toUpperCase()
      if (!id) return
      const i = this.devices.findIndex(item => address(item).toUpperCase() === id)
      if (i < 0) this.devices.push(info)
      else this.devices.splice(i, 1, info)
    })
    this.offEnd = on('s2f_ScanEnd', this.ended)
  },
  onShow() { this.visible = true },
  onReady() { this.start() },
  onHide() { this.leave() },
  onUnload() {
    this.leave()
    this.offFound?.()
    this.offEnd()
  },
  methods: {
    address, deviceName,
    ended() { this.scanning = false },
    leave() {
      if (!this.visible) return
      this.visible = false
      this.epoch++
      if (this.scanning && this.adapterOpened) invokeMethod('f2s_StopScanBle').catch(err => { this.error = errorText(err) })
      if (this.pendingId) cancelConnect(this.pendingId).catch(err => { this.error = errorText(err) })
      this.scanning = false
      this.pendingId = ''
    },
    async run(action) {
      if (this.busy || !this.visible) return
      this.busy = true
      this.error = ''
      const epoch = this.epoch
      try { await action(() => this.visible && this.epoch === epoch) }
      catch (err) { if (this.epoch === epoch) this.error = errorText(err) }
      finally { this.busy = false }
    },
    start() {
      return this.run(async active => {
        scanOwner = this
        this.devices = []
        this.scanning = true
        this.adapterOpened = false
        try {
          await invokeMethod('f2s_OpenBle')
          this.adapterOpened = true
          // Android 的打开操作已开始扫描，权限弹窗期间离页也要结束本次扫描。
          if (!active()) {
            if (scanOwner === this) await invokeMethod('f2s_StopScanBle')
            return
          }
          this.scanning = true
          await invokeMethod('f2s_ScanBle')
        }
        catch (err) { this.scanning = false; throw err }
        finally { if (scanOwner === this) scanOwner = null }
      })
    },
    stop() {
      return this.run(async () => { await invokeMethod('f2s_StopScanBle'); this.ended() })
    },
    connect(info) {
      return this.run(async active => {
        if (this.scanning) await invokeMethod('f2s_StopScanBle')
        this.ended()
        if (!active()) return
        this.pendingId = address(info)
        let ready
        try { ready = await connectDevice(info) }
        finally { this.pendingId = '' }
        if (!active()) return
        uni.setStorageSync('lastConnectedDevice', ready)
        await navigate('redirectTo', '/pages/index/connect')
      })
    }
  }
}
</script>

<style scoped>
@import './demo.css';
</style>
