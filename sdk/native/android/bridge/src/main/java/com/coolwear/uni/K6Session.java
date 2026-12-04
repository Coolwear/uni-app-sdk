package com.coolwear.uni;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import com.alibaba.fastjson.JSONObject;
import ce.com.cenewbluesdk.BleContentProvider.CEBlueSharedPreference;
import ce.com.cenewbluesdk.CEBC;
import ce.com.cenewbluesdk.entity.k6.K6_Action;
import ce.com.cenewbluesdk.entity.k6.K6_CESyncTime;
import ce.com.cenewbluesdk.entity.k6.K6_MixInfoStruct;
import ce.com.cenewbluesdk.proxy.BleFactory;
import ce.com.cenewbluesdk.proxy.CEBluetoothProxyBase;
import ce.com.cenewbluesdk.proxy.sdkhelper.BluetoothHelper;
import io.dcloud.feature.uniapp.bridge.UniJSCallback;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import static com.coolwear.uni.CoolwearBleModule.emit;
import static com.coolwear.uni.CoolwearBleModule.map;

// Session state and command completion run on the same main looper as the uni module.
final class K6Session {
    private final Handler main = new Handler(Looper.getMainLooper());
    private final BluetoothHelper ble;
    private final CEBluetoothProxyBase proxy;
    private final Context context;
    private final SharedPreferences binding;
    private String connecting;
    private boolean paused;
    private boolean connected;
    private boolean handshakeAck;
    private Map<String,Object> pendingDevice;
    private Map<String,Object> currentDevice;
    private final Map<String,Map<String,Object>> pendingSettings = new LinkedHashMap<>();
    private UniJSCallback unbinding;
    private final Runnable unbindTimeout = () -> {
        failUnbind("UNBIND_TIMEOUT", "Device did not acknowledge cancellation");
        disconnect();
    };
    private final Runnable handshakeTimeout = () -> {
        if (currentDevice == null && rawState() == CEBC.BLUE_CONNECTED) disconnect();
    };

    K6Session(Context context, BluetoothHelper ble) {
        this.context = context;
        this.ble = ble;
        this.proxy = BleFactory.getInstance().getK6Proxy();
        binding = context.getSharedPreferences("com.coolwear.uni.binding", Context.MODE_PRIVATE);
        String previous = CEBlueSharedPreference.getDevAddress();
        if (!binding.contains("mac") && BluetoothAdapter.checkBluetoothAddress(previous)) {
            binding.edit().putString("mac", previous).apply();
        }
        ble.getSendDataManager().addSendDataResultListener(K6_Action.SEND_R.REQUEST_SEND_ASYN_INFO, status -> {
            main.post(() -> onAppSyncResult(status));
            return false;
        });
    }

    int rawState() {
        return proxy.getConnectUtil().getCurrConnectState();
    }

    static int publicState(int state) {
        switch (state) {
            case CEBC.BLUE_DISCONNECT: return 6;
            case CEBC.BLUE_CONNECTING: return 3;
            case CEBC.BLUE_CONNECTED: return 4;
            default: return 0;
        }
    }

    int deviceType() { return binding.getInt("deviceType", -1); }

    boolean isIdle() { return connecting == null && rawState() == CEBC.BLUE_DISCONNECT; }

    Map<String,Object> device() {
        return !paused && rawState() == CEBC.BLUE_CONNECTED ? currentDevice : null;
    }

    void connect(JSONObject options, boolean reconnect) {
        String supplied = options.getString("mac");
        String mac = supplied == null && reconnect ? binding.getString("mac", "") :
            (supplied == null ? "" : supplied.toUpperCase(Locale.ROOT));
        if (!BluetoothAdapter.checkBluetoothAddress(mac))
            throw new CoolwearBleModule.Failure(reconnect && supplied == null ? "NO_BOUND_DEVICE" : "INVALID_ARGUMENT", "Expected a valid Android MAC address");
        if (reconnect && !mac.equals(binding.getString("mac", "")))
            throw new CoolwearBleModule.Failure("DEVICE_MISMATCH", "Requested device differs from the saved binding");
        if (unbinding != null) throw new CoolwearBleModule.Failure("DEVICE_BUSY", "Unbinding the current device");
        String active = connecting;
        if (active == null && rawState() != CEBC.BLUE_DISCONNECT) active = CEBlueSharedPreference.getDevAddress();
        if (active != null) {
            if (!paused && mac.equals(active)) {
                Map<String,Object> ready = device();
                if (ready != null && mac.equals(ready.get("deviceMac"))) emit("s2f_ConnectBle", ready);
                return;
            }
            throw new CoolwearBleModule.Failure("DEVICE_BUSY", "Wait for the current device to disconnect");
        }
        paused = false;
        connecting = mac;
        currentDevice = null;
        if (!reconnect) {
            CEBlueSharedPreference.setDeviceName(options.getString("devName") == null ? "" : options.getString("devName"));
            binding.edit().putInt("deviceType", options.get("deviceType") instanceof Number
                ? options.getIntValue("deviceType") : -1).apply();
            CEBlueSharedPreference.setCustomerId(options.getString("customerId") == null ? "" : options.getString("customerId"));
        }
        binding.edit().putString("mac", mac).apply();
        proxy.setBlueAddress(mac);
        try { ble.connectDev(mac); }
        catch (RuntimeException e) { disconnect(); throw e; }
    }

    void onState(int state) {
        main.post(() -> {
            if (state == CEBC.BLUE_DISCONNECT) {
                connected = false;
                connecting = null;
                currentDevice = null;
                pendingDevice = null;
                pendingSettings.clear();
                handshakeAck = false;
                main.removeCallbacks(handshakeTimeout);
                failUnbind("DEVICE_DISCONNECTED", "Connection lost before device acknowledgement");
                K6Ota.disconnected();
            } else if (state == CEBC.BLUE_CONNECTED) {
                if (paused) { disconnect(); return; }
                // The vendor repeats the current link state when Android changes the HID bond.
                if (connected) return;
                connected = true;
                connecting = null;
                handshakeAck = false;
                currentDevice = null;
                pendingDevice = null;
                pendingSettings.clear();
                ble.getSendDataManager().sendMixInfo(K6Handshake.create(K6_CESyncTime.getCurrentTime().getBytes()));
                main.removeCallbacks(handshakeTimeout);
                main.postDelayed(handshakeTimeout, 25000);
            }
            emit("s2f_ConnectState", map("state", publicState(state)));
        });
    }

    void onDevice(Map<String,Object> device) {
        main.post(() -> {
            if (paused || rawState() != CEBC.BLUE_CONNECTED || !binding.getString("mac", "").equals(device.get("deviceMac"))) return;
            if (currentDevice != null) {
                currentDevice = device;
                return;
            }
            pendingDevice = device;
            publishReady();
        });
    }

    void onSetting(String event, Map<String,Object> data) {
        String sourceMac = CEBlueSharedPreference.getDevAddress();
        main.post(() -> {
            if (paused || rawState() != CEBC.BLUE_CONNECTED || !binding.getString("mac", "").equals(sourceMac)) return;
            if (currentDevice == null) pendingSettings.put(event, data);
            else emit(event, data);
        });
    }

    private void onAppSyncResult(int status) {
        if (unbinding != null) {
            finishUnbind(status);
        } else if (!paused && rawState() == CEBC.BLUE_CONNECTED && currentDevice == null) {
            if (status != K6_Action.SEND_R.DATA_SEND_SUCCESS) { disconnect(); return; }
            handshakeAck = true;
            publishReady();
        }
    }

    private void publishReady() {
        if (!handshakeAck || pendingDevice == null) return;
        currentDevice = pendingDevice;
        pendingDevice = null;
        main.removeCallbacks(handshakeTimeout);
        emit("s2f_ConnectBle", currentDevice);
        for (Map.Entry<String,Map<String,Object>> entry : pendingSettings.entrySet()) {
            emit(entry.getKey(), entry.getValue());
        }
        pendingSettings.clear();
    }

    private static void requireMatchingAddress(String expected, String actual) {
        if (expected != null && actual != null && !actual.isEmpty() && !expected.equalsIgnoreCase(actual)) {
            throw new CoolwearBleModule.Failure("DEVICE_MISMATCH", "Requested device differs from the saved or active device");
        }
    }

    void disconnect(String expectedId) {
        if (!paused && (connecting != null || rawState() != CEBC.BLUE_DISCONNECT)) {
            requireMatchingAddress(expectedId, connecting);
            requireMatchingAddress(expectedId, CEBlueSharedPreference.getDevAddress());
        }
        disconnect();
    }

    void disconnect() {
        paused = true;
        connected = false;
        currentDevice = null;
        pendingDevice = null;
        pendingSettings.clear();
        handshakeAck = false;
        connecting = null;
        main.removeCallbacks(handshakeTimeout);
        failUnbind("CANCELLED", "Session closed while waiting for device acknowledgement");
        // The SDK retries against both its cached address and its persisted address.
        // Keep the customer binding separately so an explicit reconnect still works.
        proxy.setBlueAddress("");
        ble.disConnect();
    }

    private void forget() {
        disconnect();
        binding.edit().remove("mac").remove("deviceType").apply();
        CEBlueSharedPreference.setDeviceName("");
        CEBlueSharedPreference.setDeviceId("");
        CEBlueSharedPreference.setCustomerId("");
    }

    void unbind(UniJSCallback callback) {
        requireReady();
        unbinding = callback;
        main.postDelayed(unbindTimeout, 25000);
        try {
            // The SDK treats standalone PAIR_FINISH as a new pairing and pushes its default
            // profile. CW053 accepts cancellation inside APP_SYNC and ACKs that packet.
            K6_MixInfoStruct.Property cancel = new K6_MixInfoStruct.Property(
                (byte) CEBC.K6.DATA_TYPE_PAIR_FINISH, new byte[]{2, 0});
            ble.getSendDataManager().sendMixInfo(new K6_MixInfoStruct(Collections.singletonList(cancel)));
        } catch (RuntimeException e) {
            unbinding = null;
            main.removeCallbacks(unbindTimeout);
            throw e;
        }
    }

    void requireReady() {
        if (unbinding != null) throw new CoolwearBleModule.Failure("DEVICE_BUSY", "Unbinding the current device");
        if (device() == null) throw new CoolwearBleModule.Failure("DEVICE_NOT_CONNECTED", "Wait for device information");
    }

    private void finishUnbind(int status) {
        if (unbinding == null) return;
        if (status != K6_Action.SEND_R.DATA_SEND_SUCCESS) {
            failUnbind("UNBIND_FAILED", "Device did not confirm cancellation");
            return;
        }
        UniJSCallback callback = unbinding;
        unbinding = null;
        main.removeCallbacks(unbindTimeout);
        try {
            String mac = binding.getString("mac", "");
            if (BluetoothAdapter.checkBluetoothAddress(mac)) {
                BluetoothDevice device = BluetoothAdapter.getDefaultAdapter().getRemoteDevice(mac);
                if (device.getBondState() == BluetoothDevice.BOND_BONDED) ble.removeBond(device);
            }
            forget();
            callback.invoke(map("ok", true, "data", "success"));
        } catch (RuntimeException e) {
            callback.invoke(map("ok", false, "code", "UNBIND_CLEANUP_FAILED", "message", e.toString()));
        }
    }

    private void failUnbind(String code, String reason) {
        if (unbinding == null) return;
        UniJSCallback callback = unbinding;
        unbinding = null;
        main.removeCallbacks(unbindTimeout);
        callback.invoke(map("ok", false, "code", code, "message", reason));
    }
}
