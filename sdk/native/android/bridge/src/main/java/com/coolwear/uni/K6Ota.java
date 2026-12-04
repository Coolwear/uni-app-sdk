package com.coolwear.uni;

import android.os.Handler;
import android.os.Looper;
import ce.com.cenewbluesdk.entity.k6.K6_OTAStateInfo;
import ce.com.cenewbluesdk.ota.ota_modea.DealOtaFile;
import ce.com.cenewbluesdk.ota.ota_modea.OTASendEntity;
import ce.com.cenewbluesdk.ota.ota_modea.OtaUtil;
import ce.com.cenewbluesdk.proxy.sdkhelper.BluetoothHelper;
import java.io.File;
import java.nio.file.Files;
import static ce.com.cenewbluesdk.entity.k6.K6_Action.RCVD.RCVD_OTA_INFO;
import static ce.com.cenewbluesdk.entity.k6.K6_Action.RCVD.RCVD_OTA_PROGRESS;
import static com.coolwear.uni.CoolwearBleModule.emit;
import static com.coolwear.uni.CoolwearBleModule.map;

final class K6Ota {
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final long INACTIVITY_MS = 45000;
    private static volatile K6Ota active;
    private static K6Session session;
    private int progress;
    private int size;
    private int crc;

    private final Runnable timeout = () -> {
        if (active != this) return;
        fail("OTA_TIMEOUT", "No OTA progress or final device status for 45 seconds");
        // Drop any commands still queued by the vendor before accepting a retry.
        session.disconnect();
    };

    private void waitForDevice() {
        MAIN.removeCallbacks(timeout);
        MAIN.postDelayed(timeout, INACTIVITY_MS);
    }

    static void listen(BluetoothHelper ble, K6Session currentSession) {
        session = currentSession;
        ble.setHandler(new Handler(Looper.getMainLooper(), msg -> {
            K6Ota attempt = active;
            if (attempt == null || attempt.size == 0) return false;
            if (msg.what == RCVD_OTA_PROGRESS.hashCode()) {
                attempt.waitForDevice();
                attempt.progress = msg.arg1;
                emit("s2f_OtaProgress", map("status", "transferring", "otaProgress", msg.arg1));
            } else if (msg.what == RCVD_OTA_INFO.hashCode()) {
                Object data = msg.getData().getSerializable("data");
                if (data instanceof K6_OTAStateInfo) attempt.deviceStatus((K6_OTAStateInfo)data);
            }
            return false;
        }));
    }

    static void start(File file, String newVersion, String oldVersion, BluetoothHelper ble) {
        if (active != null) throw new CoolwearBleModule.Failure("OTA_BUSY", "An OTA transfer is already active");
        K6Ota attempt = new K6Ota();
        active = attempt;
        // The library consumes local files. Validate with the same vendor parser before dispatch;
        // its public transfer entry point silently ignores an invalid container.
        new Thread(() -> {
            try {
                OTASendEntity image = new DealOtaFile(Files.readAllBytes(file.toPath())).getOTASendEntity();
                image.initOTAData(OtaUtil.versionStr2Map(oldVersion));
                int size = image.getOtaFileLen();
                int crc = image.getOtaFileCRC() & 65535;
                MAIN.post(() -> {
                    if (active != attempt) return;
                    attempt.size = size;
                    attempt.crc = crc;
                    attempt.waitForDevice();
                    try { ble.getTransfer().otaUpgrade(file.getAbsolutePath(), newVersion, oldVersion); }
                    catch (RuntimeException e) { attempt.fail("OTA_START_FAILED", e.toString()); }
                });
            } catch (Exception e) {
                MAIN.post(() -> attempt.fail("INVALID_FIRMWARE", e.toString()));
            }
        }, "Coolwear-OTA-check").start();
    }

    private void deviceStatus(K6_OTAStateInfo report) {
        int status = report.getStatus();
        if (status == OTASendEntity.OTA_FINISH_SUCCESS) {
            if (report.getFile_size() != size || (report.getFile_crc16() & 65535) != crc) {
                fail("OTA_FILE_MISMATCH", "Device reported completion for a different firmware image");
                return;
            }
            active = null;
            MAIN.removeCallbacks(timeout);
            emit("s2f_OtaProgress", map("status", "sent", "otaProgress", 100));
        } else if (status > OTASendEntity.OTA_FINISH_SUCCESS) {
            fail("OTA_DEVICE_" + status, "Device rejected the OTA image (status " + status + ")");
        } else waitForDevice();
    }

    static void disconnected() {
        K6Ota interrupted = active;
        if (interrupted == null) return;
        MAIN.post(() -> {
            if (active != interrupted) return;
            active = null;
            MAIN.removeCallbacks(interrupted.timeout);
            emit("s2f_OtaProgress", map("status", "disconnected", "otaProgress", interrupted.progress));
        });
    }

    private void fail(String code, String message) {
        if (active != this) return;
        active = null;
        MAIN.removeCallbacks(timeout);
        emit("s2f_OtaProgress", map("status", "failed", "otaProgress", progress, "code", code, "message", message));
    }
}
