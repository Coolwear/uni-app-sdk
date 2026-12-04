package com.coolwear.uni;

import android.app.Notification;
import android.os.SystemClock;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import ce.com.cenewbluesdk.entity.k6.K6_MessageNoticeStruct;
import ce.com.cenewbluesdk.proxy.sdkhelper.BluetoothHelper;

public final class CoolwearNotificationListener extends NotificationListenerService {
    private String previousKey = "";
    private long previousTime;

    @Override public void onNotificationPosted(StatusBarNotification item) {
        if (item == null || !CoolwearBleModule.canForwardAlerts() ||
            !getSharedPreferences("com.coolwear.uni.alerts", MODE_PRIVATE).getBoolean("messages", false)) return;
        String origin = item.getPackageName();
        Notification notification = item.getNotification();
        if (origin == null || getPackageName().equals(origin) || origin.contains("incallui") ||
            "com.android.systemui".equals(origin) || notification == null ||
            (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        String title = text(notification.extras.getCharSequence(Notification.EXTRA_TITLE));
        String body = text(notification.extras.getCharSequence(Notification.EXTRA_TEXT));
        if (body.isEmpty()) body = text(notification.tickerText);
        if (body.equals("misscall") || (body.isEmpty() && title.isEmpty())) return;
        String key = origin + '\0' + title + '\0' + body;
        long now = SystemClock.elapsedRealtime();
        if (key.equals(previousKey) && now - previousTime < 1500) return;
        previousKey = key;
        previousTime = now;
        BluetoothHelper.getInstance().getSendBlueData().sendPushMessage(title, K6_MessageNoticeStruct.TYPE_MSG, body);
    }

    private static String text(CharSequence value) { return value == null ? "" : value.toString().trim(); }
}
