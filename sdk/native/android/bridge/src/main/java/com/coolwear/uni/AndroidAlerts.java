package com.coolwear.uni;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Context;
import android.content.ContextWrapper;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.telephony.PhoneStateListener;
import android.telephony.TelephonyManager;
import ce.com.cenewbluesdk.BleContentProvider.CEBlueSharedPreference;
import ce.com.cenewbluesdk.CEBC;
import ce.com.cenewbluesdk.proxy.sdkhelper.BluetoothHelper;
import ce.com.cenewbluesdk.proxy.sdkhelper.SendBlueToothData;
import io.dcloud.feature.uniapp.bridge.UniJSCallback;
import static com.coolwear.uni.CoolwearBleModule.map;

final class AndroidAlerts {
    private static final String[] CALL_PERMISSIONS = {
        Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_CALL_LOG
    };
    private static int nextRequestCode = 0x6200;
    private static AndroidAlerts requestOwner;
    private static PhoneStateListener callListener;
    private UniJSCallback pending;
    private int requestCode;
    private boolean enableAfterGrant;

    static boolean hasNotificationAccess(Context context) {
        ComponentName component = new ComponentName(context, CoolwearNotificationListener.class);
        if (Build.VERSION.SDK_INT >= 27)
            return context.getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(component);
        String list = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
        if (list != null) for (String item : list.split(":")) {
            if (component.equals(ComponentName.unflattenFromString(item))) return true;
        }
        return false;
    }

    static void openNotificationSettings(Context context) {
        if (Build.VERSION.SDK_INT >= 30) {
            ComponentName component = new ComponentName(context, CoolwearNotificationListener.class);
            Intent detail = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component.flattenToString())
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { context.startActivity(detail); return; }
            catch (ActivityNotFoundException ignored) { }
        }
        try {
            context.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            throw new CoolwearBleModule.Failure("SETTINGS_UNAVAILABLE", "Notification listener settings unavailable");
        }
    }

    static void setMessages(Context context, boolean enable) {
        context.getSharedPreferences("com.coolwear.uni.alerts", Context.MODE_PRIVATE)
            .edit().putBoolean("messages", enable).apply();
    }

    private static Activity activityOf(Context context) {
        while (context instanceof ContextWrapper) {
            if (context instanceof Activity) return (Activity)context;
            Context base = ((ContextWrapper)context).getBaseContext();
            if (base == context) break;
            context = base;
        }
        throw new CoolwearBleModule.Failure("ACTIVITY_UNAVAILABLE", "A foreground Activity is required");
    }

    private static boolean hasCallAccess(Context context) {
        if (!supportsCalls(context)) return false;
        for (String permission : CALL_PERMISSIONS)
            if (context.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }

    private static boolean supportsCalls(Context context) {
        return context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
            && context.getSystemService(TelephonyManager.class) != null;
    }

    void requestCallAccess(Context host, boolean enable, UniJSCallback callback) {
        if (requestOwner != null) throw new CoolwearBleModule.Failure("PERMISSION_REQUEST_IN_PROGRESS", "A call permission request is pending");
        if (hasCallAccess(host) || !supportsCalls(host)) {
            completeCallAccess(host, enable, callback);
            return;
        }
        Activity activity = activityOf(host);
        requestOwner = this;
        pending = callback;
        enableAfterGrant = enable;
        requestCode = nextRequestCode;
        nextRequestCode = nextRequestCode == 0x62ff ? 0x6200 : nextRequestCode + 1;
        try { activity.requestPermissions(CALL_PERMISSIONS.clone(), requestCode); }
        catch (RuntimeException e) { clearRequest(); throw e; }
    }

    void onPermissionsResult(Context host, int code) {
        if (code != requestCode || requestOwner != this) return;
        UniJSCallback callback = pending;
        boolean enable = enableAfterGrant;
        clearRequest();
        try { completeCallAccess(host, enable, callback); }
        catch (RuntimeException e) {
            callback.invoke(map("ok", false, "code", "CALL_LISTENER_FAILED", "message", e.toString()));
        }
    }

    private static void completeCallAccess(Context host, boolean enable, UniJSCallback callback) {
        boolean granted = hasCallAccess(host);
        if (!enable) {
            callback.invoke(map("ok", true, "data", granted));
            return;
        }
        if (!granted) {
            callback.invoke(map("ok", false, "code", "PERMISSION_DENIED", "message", "Call reminder permissions were denied"));
            return;
        }
        Context context = host.getApplicationContext();
        CEBlueSharedPreference.getInstance(context);
        CEBlueSharedPreference.setAppDevicePushPhone("1");
        try { if (CoolwearBleModule.isOpen()) restoreCalls(context); }
        catch (RuntimeException e) { CEBlueSharedPreference.setAppDevicePushPhone("0"); throw e; }
        callback.invoke(map("ok", true, "data", "success"));
    }

    static void restoreCalls(Context context) {
        CEBlueSharedPreference.getInstance(context);
        if (callListener == null && CEBlueSharedPreference.getAppDevicePushPhone() == 1 && hasCallAccess(context)) {
            PhoneStateListener listener = new PhoneStateListener() {
                private boolean incoming;

                @Override public void onCallStateChanged(int state, String number) {
                    if (callListener != this || !CoolwearBleModule.canForwardAlerts()) {
                        incoming = false;
                        return;
                    }
                    SendBlueToothData sender = BluetoothHelper.getInstance().getSendBlueData();
                    if (state == TelephonyManager.CALL_STATE_RINGING) {
                        incoming = true;
                        sender.sendIncomingCall("", number == null ? "" : number);
                    } else if (incoming && state == TelephonyManager.CALL_STATE_OFFHOOK) {
                        sender.sendCall(CEBC.K6.CALL_CMD_ANSWER_CALL);
                    } else if (incoming && state == TelephonyManager.CALL_STATE_IDLE) {
                        sender.sendCall(CEBC.K6.CALL_CMD_HANGUP_CALL);
                        incoming = false;
                    }
                }
            };
            context.getSystemService(TelephonyManager.class).listen(listener, PhoneStateListener.LISTEN_CALL_STATE);
            callListener = listener;
        }
    }

    static void stopCalls(Context context) {
        PhoneStateListener previous = callListener;
        callListener = null;
        if (previous != null) {
            TelephonyManager manager = context.getSystemService(TelephonyManager.class);
            if (manager != null) {
                try { manager.listen(previous, PhoneStateListener.LISTEN_NONE); }
                catch (SecurityException e) { if (hasCallAccess(context)) throw e; }
            }
        }
    }

    static void disableCalls(Context context) {
        if (requestOwner != null && requestOwner.enableAfterGrant) requestOwner.cancelRequest();
        CEBlueSharedPreference.getInstance(context);
        CEBlueSharedPreference.setAppDevicePushPhone("0");
        stopCalls(context);
    }

    void cancelRequest() {
        if (requestOwner != this) return;
        UniJSCallback callback = pending;
        clearRequest();
        callback.invoke(map("ok", false, "code", "CANCELLED", "message", "Call permission request cancelled"));
    }

    private void clearRequest() {
        requestOwner = null;
        pending = null;
        enableAfterGrant = false;
    }
}
