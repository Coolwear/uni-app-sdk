package com.coolwear.uni;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.le.ScanResult;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.alibaba.fastjson.JSONObject;
import ce.com.cenewbluesdk.CEBC;
import ce.com.cenewbluesdk.entity.MyBleDevice;
import ce.com.cenewbluesdk.proxy.interfaces.OnScanDevListener;
import ce.com.cenewbluesdk.proxy.sdkhelper.BluetoothHelper;
import io.dcloud.feature.uniapp.annotation.UniJSMethod;
import io.dcloud.feature.uniapp.bridge.UniJSCallback;
import io.dcloud.feature.uniapp.common.UniModule;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public class CoolwearBleModule extends UniModule {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final BluetoothHelper BLE = BluetoothHelper.getInstance();
    private static K6Session session;
    private static boolean opened;
    private static volatile boolean scanning;
    private static volatile boolean scanned;
    // The K6 stack has one connection and one receiver per data type for the whole process.
    private static volatile UniJSCallback subscriber;
    private UniJSCallback ownedSubscription;
    private final AndroidAlerts alerts = new AndroidAlerts();

    static boolean isOpen() { return opened; }

    static boolean canForwardAlerts() {
        return opened && session != null && session.device() != null;
    }

    static Map<String, Object> map(Object... pairs) {
        Map<String, Object> result = new LinkedHashMap<>();
        for (int i = 0; i < pairs.length; i += 2) result.put((String) pairs[i], pairs[i + 1]);
        return result;
    }

    static void emit(String event, Object data) {
        UniJSCallback target = subscriber;
        if (target != null) MAIN.post(() -> {
            if (target == subscriber) target.invokeAndKeepAlive(map("event", event, "data", data));
        });
    }

    @UniJSMethod(uiThread = true)
    public void subscribe(JSONObject options, UniJSCallback callback) {
        if (subscriber != null && subscriber != callback) subscriber.invoke(map("closed", true));
        ownedSubscription = callback;
        subscriber = callback;
    }

    private void releaseSubscription() {
        if (ownedSubscription != null && subscriber == ownedSubscription) {
            subscriber = null;
            ownedSubscription.invoke(map("closed", true));
        }
        ownedSubscription = null;
    }

    @UniJSMethod(uiThread = true)
    public void unsubscribe(JSONObject options, UniJSCallback callback) {
        releaseSubscription();
        if (callback != null) callback.invoke(map("ok", true, "data", null));
    }

    @Override public void onActivityDestroy() {
        alerts.cancelRequest();
        if (ownedSubscription != null && subscriber == ownedSubscription && session != null)
            close(mUniSDKInstance.getContext().getApplicationContext());
        releaseSubscription();
        super.onActivityDestroy();
    }

    @Override public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        alerts.onPermissionsResult(mUniSDKInstance.getContext(), requestCode);
    }

    @UniJSMethod(uiThread = true)
    public void execute(JSONObject request, UniJSCallback callback) {
        if (callback == null) return;
        Map<String, Object> response;
        try {
            if (request == null || !(request.get("method") instanceof String)) {
                throw new IllegalArgumentException("method is required");
            }
            JSONObject p = request.getJSONObject("params");
            if (p == null) p = new JSONObject();
            String method = request.getString("method");
            if ("f2s_check_call_permissions".equals(method) ||
                ("f2s_call_notification".equals(method) && K6Commands.flag(p, "isOpen") == 1)) {
                alerts.requestCallAccess(mUniSDKInstance.getContext(), "f2s_call_notification".equals(method), callback);
                return;
            }
            if ("f2s_UnbindBle".equals(method) && opened) {
                session.unbind(callback);
                return;
            }
            Object data = dispatch(method, p);
            response = map("ok", true, "data", data);
        } catch (Failure e) {
            response = map("ok", false, "code", e.code, "message", e.getMessage());
        } catch (SecurityException e) {
            response = map("ok", false, "code", "PERMISSION_DENIED", "message", e.getMessage());
        } catch (IllegalArgumentException | ClassCastException e) {
            response = map("ok", false, "code", "INVALID_ARGUMENT", "message", e.getMessage());
        } catch (RuntimeException e) {
            response = map("ok", false, "code", "NATIVE_ERROR", "message", e.toString());
        }
        callback.invoke(response);
    }

    static class Failure extends RuntimeException {
        final String code;
        Failure(String code, String message) { super(message); this.code = code; }
    }

    private Object dispatch(String method, JSONObject p) {
        Context context = mUniSDKInstance.getContext().getApplicationContext();
        switch (method) {
            case "f2s_isNotificationListenerEnabled": return AndroidAlerts.hasNotificationAccess(context);
            case "f2s_openNotificationListenerSettings": AndroidAlerts.openNotificationSettings(context); return "success";
            case "f2s_onOff_msg_switch": AndroidAlerts.setMessages(context, K6Commands.flag(p, "isOpen") == 1); return "success";
            case "f2s_call_notification": AndroidAlerts.disableCalls(context); return "success";
            // SDK 1.4.3 has no extended alarm/medication protocol.
            case "f2s_req_alarm_data":
            case "f2s_add_alarm":
            case "f2s_alarm_setting":
            case "f2s_alarm_command":
            case "f2s_Set_Drug_Alarm":
            case "f2s_OpenBp": throw new Failure("UNSUPPORTED_METHOD", method);
        }
        if (method.equals("f2s_OpenBle")) {
            ensureAvailable(context);
            if (session == null) {
                BLE.init();
                BLE.initProxy(context);
                session = new K6Session(context, BLE);
                new K6Events(BLE, session).register();
                K6Ota.listen(BLE, session);
                configureScanner(context);
            }
            opened = true;
            AndroidAlerts.restoreCalls(context);
            if (session.isIdle()) startScan();
            return "success";
        }
        if (method.equals("f2s_CloseBle")) {
            if (opened) close(context);
            return "success";
        }
        if (!opened && method.equals("f2s_ConnectState")) return 0;
        if (!opened) throw new Failure("NOT_INITIALIZED", "Call initialize first");
        switch (method) {
            case "f2s_ScanBle":
                ensureAvailable(context);
                startScan();
                break;
            case "f2s_StopScanBle":
                stopScan();
                break;
            case "f2s_DisConnectBle":
                session.disconnect(p.getString("mac"));
                scanned = false;
                break;
            case "f2s_ConnectState":
                int state = session.rawState();
                if (state == CEBC.BLUE_DISCONNECT && (scanning || scanned)) return scanning ? 1 : 2;
                return K6Session.publicState(state);
            case "f2s_ConnectBle":
            case "f2s_ReconnectBle":
                ensureAvailable(context);
                stopScan();
                scanned = false;
                session.connect(p, method.equals("f2s_ReconnectBle"));
                break;
            default:
                session.requireReady();
                return K6Commands.execute(method, p, BLE);
        }
        return "success";
    }

    private static void close(Context context) {
        stopScan();
        scanned = false;
        opened = false;
        try { AndroidAlerts.stopCalls(context); }
        finally { session.disconnect(); }
    }

    private static void ensureAvailable(Context context) {
        String[] required = Build.VERSION.SDK_INT >= 31
            ? new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}
            : new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
        for (String permission : required) {
            if (context.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED)
                throw new Failure("PERMISSION_DENIED", permission);
        }
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled()) throw new Failure("BLUETOOTH_UNAVAILABLE", "Bluetooth unavailable");
    }

    private static void startScan() {
        if (scanning) return;
        scanned = false;
        scanning = true;
        try { BLE.startScan(); }
        catch (RuntimeException e) { scanning = false; throw e; }
    }

    private static void stopScan() {
        if (!scanning) return;
        BLE.stopScan();
        scanning = false;
        scanned = true;
        emit("s2f_ScanEnd", map("state", true));
    }

    private static void configureScanner(Context context) {
        BLE.scanningDeviceInit(context, new OnScanDevListener() {
            @Override public void onFindDev(ScanResult unused) {}
            @Override public void onFindDevList(ScanResult result, List<MyBleDevice> list, MyBleDevice device) {
                if (!scanning || device == null || device.getmK6ManufacturerInfo() == null) return;
                BluetoothDevice peripheral = device.getmBluetoothDevice();
                if (peripheral == null) return;
                Map<String, Object> found = map("deviceName", device.getName(), "deviceMac", peripheral.getAddress(),
                    "deviceRssi", device.getRssi(), "connectionState", 0);
                if (result != null && result.getScanRecord() != null) {
                    int key = device.getmK6ManufacturerInfo().pid;
                    K6Advertisement.addIdentity(found, result.getScanRecord().getManufacturerSpecificData(key),
                        result.getScanRecord().getBytes());
                }
                emit("s2f_ScanBle", found);
            }
        });
        BLE.setBlueScanComplete(() -> {
            if (!scanning) return;
            scanning = false;
            scanned = true;
            emit("s2f_ScanEnd", map("state", true));
        });
    }
}
