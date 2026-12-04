<template>
  <view class="page">
    <view class="card">
      <text class="heading">{{ name || '设备调试' }}</text>
      <text class="detail" selectable>{{ deviceId || '设备已断开，可返回首页重连。' }}</text>
      <text v-if="deviceId" class="detail">当前固件 {{ version || '等待读取' }}</text>
      <button v-if="deviceId" :disabled="locked" @click="disconnect">断开连接</button>
    </view>
    <view v-if="deviceId" class="card">
      <text class="heading">设备数据</text>
      <text class="detail">电量　{{ battery == null ? '等待上报' : battery + '%' + (charging ? '（充电中）' : '') }}</text>
      <view class="entry">
        <text class="detail">最近步数记录　{{ sampleText('steps') }}</text>
        <text class="detail">心率　{{ sampleText('heart', ' bpm') }}</text>
        <text class="detail">血氧　{{ sampleText('spo2', '%') }}</text>
        <text class="detail">HRV　{{ sampleText('hrv') }}</text>
        <text class="detail">压力／设备测量原值　{{ sampleText('stress') }}</text>
        <view class="row">
          <button :disabled="locked" @click="report(true)">开启数据上报</button>
          <button :disabled="locked" @click="report(false)">暂停数据上报</button>
        </view>
      </view>
    </view>
    <view v-if="deviceId" class="card">
      <text class="heading">手动测量</text>
      <picker :range="kinds" :value="selected" :disabled="locked" @change="selectKind">
        <view>测量项目　{{ kinds[selected] }}　⌄</view>
      </picker>
      <view class="row">
        <button :disabled="locked" @click="measure(true)">开始测量</button>
        <button :disabled="locked" @click="measure(false)">停止测量</button>
      </view>
      <view class="row">
        <button :disabled="locked" @click="find(true)">查找设备</button>
        <button :disabled="locked" @click="find(false)">停止查找</button>
      </view>
    </view>
    <view v-if="deviceId || ota" class="card">
      <text class="heading">固件升级</text>
      <text class="detail">请使用与设备型号匹配的固件，填写 App 可读取的本机绝对路径。传输结束后重新连接并核对固件版本。</text>
      <input v-model="filePath" placeholder="本地固件绝对路径" :disabled="locked" />
      <input v-model="newVersion" placeholder="目标固件版本" :disabled="locked" />
      <button :disabled="locked || !deviceId || !version || !filePath.trim() || !newVersion.trim()" @click="startOta">确认升级资料</button>
      <text v-if="ota" class="note" selectable>{{ ota }}</text>
    </view>
    <text v-if="feedback" class="note" selectable>{{ feedback }}</text>
    <text v-if="error" class="error" selectable>{{ error }}</text>
  </view>
</template>

<script>
import { invokeMethod, on } from '../../sdk/coolwear/index.js'
import { address, confirm, deviceName, errorText, session } from './demo.js'

const measurements = ['f2s_OpenHeartRate', 'f2s_OpenO2', 'f2s_OpenHRV', 'f2s_OpenStress']
// 快速返回又进入调试页时，先等上一页发完停止指令。
let previousCleanup = Promise.resolve()

export default {
  data() {
    return { deviceId: '', name: '', version: '', session: -1, battery: null, charging: false, samples: {},
      kinds: ['心率', '血氧', 'HRV', '压力／设备测量'], selected: 0, busy: false, visible: false,
      reporting: false, finding: false, measuring: [], filePath: '', newVersion: '', transferring: false,
      ota: '', feedback: '', error: '' }
  },
  computed: { locked() { return this.busy || this.transferring } },
  onLoad() {
    this.sync()
    this.offEvents = [
      on('s2f_ConnectBle', this.sync),
      on('s2f_ConnectState', this.sync),
      on('s2f_BatteryInfo', this.sync),
      on('s2f_StepInfo', data => this.updateLatest('steps', data.startTime, data.step)),
      on('s2f_HeartRateData', data => this.batch('heart', data)),
      on('s2f_O2Data', data => this.batch('spo2', data)),
      on('s2f_HrvStressData', ({ resultData }) => {
        for (const sample of resultData) {
          this.updateLatest(sample.metric === 'hrv' ? 'hrv' : 'stress', sample.startTime, sample.value)
        }
      }),
      on('s2f_OtaProgress', this.otaProgress)
    ]
  },
  onShow() { this.visible = true; this.sync() },
  onHide() { this.visible = false },
  onBackPress() {
    if (!this.transferring) return false
    uni.showToast({ title: '正在传输固件', icon: 'none' })
    return true
  },
  onUnload() {
    this.visible = false
    this.offEvents.forEach(off => off())
    const sequence = this.session
    previousCleanup = Promise.all([previousCleanup, this.pendingAction])
      .then(() => this.stopPageCommands(sequence)).catch(err => console.error(errorText(err)))
  },
  methods: {
    sync() {
      if (session.sequence !== this.session) {
        this.samples = {}
        this.measuring = []
        this.reporting = this.finding = false
        this.feedback = ''
        this.session = session.sequence
      }
      this.deviceId = address(session.device)
      this.version = session.device?.deviceVersion || ''
      this.name = this.deviceId ? deviceName(session.device) : ''
      this.battery = session.battery?.battery ?? null
      this.charging = Boolean(session.battery?.chargerStatus)
    },
    updateLatest(key, time, value) {
      if (session.device && Number.isFinite(time) && Number.isFinite(value) && (!this.samples[key] || time >= this.samples[key].time))
        this.samples = { ...this.samples, [key]: { time, value } }
    },
    batch(key, data) {
      for (const sample of data.resultData) this.updateLatest(key, sample.startTime, sample.value)
    },
    sampleText(key, unit = '') {
      return this.samples[key] ? String(this.samples[key].value) + unit : '等待上报'
    },
    selectKind(e) { this.selected = Number(e.detail.value) },
    run(action) {
      if (this.locked || !this.visible || !this.deviceId) return
      this.busy = true
      this.error = this.feedback = ''
      const sequence = this.session
      const same = () => sequence === session.sequence && !!session.device
      this.pendingAction = previousCleanup.then(() => {
        if (this.visible && same()) return action(same)
      }).catch(err => { this.error = errorText(err) }).finally(() => { this.busy = false })
      return this.pendingAction
    },
    report(enabled) {
      return this.run(async same => {
        await invokeMethod('f2s_SetDataSwitch', { open: Number(enabled) })
        if (same()) { this.reporting = enabled; this.feedback = '已提交上报设置' }
      })
    },
    measure(start) {
      const index = this.selected
      const method = measurements[index]
      return this.run(async same => {
        await invokeMethod(method, { open: Number(start) })
        if (!same()) return
        this.measuring = this.measuring.filter(item => item !== method)
        if (start) this.measuring.push(method)
        this.feedback = '已提交' + this.kinds[index] + (start ? '开始' : '停止') + '测量请求'
      })
    },
    find(enabled) {
      return this.run(async same => {
        await invokeMethod('f2s_FindDevice', { open: Number(enabled) })
        if (same()) { this.finding = enabled; this.feedback = '已提交查找设置' }
      })
    },
    async stopPageCommands(sequence) {
      const commands = [...this.measuring]
      if (this.finding) commands.push('f2s_FindDevice')
      if (this.reporting) commands.push('f2s_SetDataSwitch')
      for (const method of commands) {
        if (session.sequence !== sequence || !session.device || this.transferring) return
        try { await invokeMethod(method, { open: 0 }) } catch (err) { console.error(errorText(err)) }
      }
    },
    disconnect() { return this.run(() => invokeMethod('f2s_DisConnectBle', { mac: this.deviceId })) },
    otaProgress(event) {
      const states = { transferring: '正在传输', sent: '文件已发送', failed: '传输失败', disconnected: '传输中断' }
      this.transferring = event.status === 'transferring'
      this.ota = [states[event.status], event.otaProgress + '%', event.message].filter(Boolean).join(' · ')
    },
    startOta() {
      return this.run(async same => {
        const options = { filePath: this.filePath.trim(), newVersion: this.newVersion.trim(), oldVersion: this.version }
        if (!options.filePath || !options.newVersion || !options.oldVersion) throw new Error('请先核对固件路径和版本')
        const message = [this.name, this.deviceId, options.oldVersion + ' → ' + options.newVersion, options.filePath].join('\n')
        if (!await confirm('确认设备、版本和固件路径', message) || !same() || !this.visible) return
        this.transferring = true
        this.ota = '正在请求设备升级'
        try { await invokeMethod('f2s_startOta', options) }
        catch (err) { this.transferring = false; this.ota = ''; throw err }
      })
    }
  }
}
</script>

<style scoped>
@import './demo.css';
</style>
