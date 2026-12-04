#import "WXModuleProtocol.h"
#import <BluetoothLibrary/CEProductK6.h>
#import "CWCommands.h"
#import "CWEvents.h"

// A manual disconnect pauses the vendor's automatic reconnect until the next
// explicit connection. The saved binding stays available to reconnect.
@interface CWSessionProduct : CEProductK6
@property (nonatomic) BOOL reconnectPaused;
@property (nonatomic, copy) NSString *requestedUUID;
@end
@implementation CWSessionProduct
- (void)startAutoConnect {
    if (!self.reconnectPaused && [self.requestedUUID isEqualToString:self.lastConnectUUId]) [super startAutoConnect];
}
@end

static void success(WXModuleKeepAliveCallback cb, id value) {
    if (cb) cb(@{@"ok":@YES, @"data":value ?: NSNull.null}, NO);
}
static void failure(WXModuleKeepAliveCallback cb, NSString *code, NSString *message) {
    if (cb) cb(@{@"ok":@NO, @"code":code, @"message":message}, NO);
}

static NSInteger stateCode(ProductStatus state) {
    switch (state) {
        case ProductStatus_none: return 0;
        case ProductStatus_searching: return 1;
        case ProductStatus_connecting: return 3;
        case ProductStatus_connected: return 3;
        // Notification discovery is complete; device information is still pending.
        case ProductStatus_completed: return 3;
        case ProductStatus_powerOff:
        case ProductStatus_disconnected: return 6;
    }
    return 0;
}

// Check the length fields before passing an application-provided file to the
// original SDK, which verifies the package and item CRCs.
static BOOL validImage(NSData *file) {
    if (file.length < 7 || file.length > INT32_MAX) return NO;
    const uint8_t *bytes = file.bytes;
    uint32_t length;
    memcpy(&length, bytes, 4);
    if (length != file.length || bytes[6] == 0) return NO;
    NSUInteger offset = 7;
    for (NSUInteger i = 0; i < bytes[6]; i++) {
        if (file.length - offset < 18) return NO;
        uint8_t headerSize = bytes[offset];
        uint32_t itemSize;
        memcpy(&itemSize, bytes + offset + 12, 4);
        if (headerSize < 18 || headerSize > file.length - offset || itemSize > file.length - offset - headerSize) return NO;
        offset += headerSize + itemSize;
    }
    return offset == file.length;
}

@interface CWUniBleModule : NSObject <WXModuleProtocol>
@property (nonatomic, strong) CWSessionProduct *product;
@property (nonatomic, copy) WXModuleKeepAliveCallback listener;
@property (nonatomic, strong) NSMutableDictionary<NSUUID *, WXModuleKeepAliveCallback> *pendingReplies;
@property (nonatomic, copy) WXModuleKeepAliveCallback otaStartReply;
@property (nonatomic) NSUInteger otaID;
@property (nonatomic) NSInteger connectionState;
@property (nonatomic) NSUInteger sessionID;
@property (nonatomic) BOOL scanning;
@property (nonatomic, strong) NSTimer *scanTimer;
@property (nonatomic, strong) NSMutableDictionary *seen;
@property (nonatomic, copy) NSDictionary *selectedDevice;
@property (nonatomic, copy) NSDictionary *currentDevice;
@property (nonatomic, copy) NSDictionary *pendingOta;
@property (nonatomic) BOOL otaActive;
@property (nonatomic) NSInteger otaProgress;
@end

@implementation CWUniBleModule
WX_EXPORT_METHOD(@selector(execute:callback:))
WX_EXPORT_METHOD(@selector(subscribe:callback:))
WX_EXPORT_METHOD(@selector(unsubscribe:callback:))

- (dispatch_queue_t)targetExecuteQueue { return dispatch_get_main_queue(); }

- (void)subscribe:(NSDictionary *)options callback:(WXModuleKeepAliveCallback)cb {
    if (!NSThread.isMainThread) { dispatch_async(dispatch_get_main_queue(), ^{ [self subscribe:options callback:cb]; }); return; }
    if (self.listener) self.listener(@{@"event":@"subscriptionEnd", @"data":@{}}, NO);
    self.listener = cb;
}
- (void)unsubscribe:(NSDictionary *)options callback:(WXModuleKeepAliveCallback)cb {
    if (!NSThread.isMainThread) { dispatch_async(dispatch_get_main_queue(), ^{ [self unsubscribe:options callback:cb]; }); return; }
    if (self.listener) self.listener(@{@"event":@"subscriptionEnd", @"data":@{}}, NO);
    self.listener = nil;
    success(cb, @YES);
}
- (void)emit:(NSString *)event data:(NSDictionary *)data {
    if (self.listener) self.listener(@{@"event":event, @"data":data}, YES);
}
- (void)publishState:(NSInteger)state {
    if (self.connectionState == state) return;
    self.connectionState = state;
    [self emit:@"s2f_ConnectState" data:@{@"state":@(state)}];
}
- (void)dealloc {
    [NSNotificationCenter.defaultCenter removeObserver:self];
    [_scanTimer invalidate];
    [_product stopScan];
    _product.reconnectPaused = YES;
    [_product.connect cancel];
}
- (void)initializeProduct {
    if (self.product) return;
    NSNotificationCenter *nc = NSNotificationCenter.defaultCenter;
    [nc addObserver:self selector:@selector(scanned:) name:ScanPeripheralsNoticeKey object:nil];
    [nc addObserver:self selector:@selector(received:) name:CEProductK6ReceiveDataNoticeKey object:nil];
    self.seen = [NSMutableDictionary dictionary];
    self.product = [CWSessionProduct new];
    self.product.reconnectPaused = YES;
    self.product.connect.time = 0;
    __weak typeof(self) weakSelf = self;
    self.product.connectStatusChanged = ^(ProductStatus status) { [weakSelf changed:status]; };
}
- (void)awaitBluetooth:(WXModuleKeepAliveCallback)cb attempts:(NSInteger)attempts {
    CBManagerState state = self.product.state;
    if (state == CBManagerStatePoweredOn) { success(cb, @YES); return; }
    if ((state == CBManagerStateUnknown || state == CBManagerStateResetting) && attempts > 0) {
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 10), dispatch_get_main_queue(), ^{
            [self awaitBluetooth:cb attempts:attempts - 1];
        });
    } else {
        failure(cb, state == CBManagerStateUnauthorized ? @"PERMISSION_DENIED" : @"BLE_NOT_READY",
                [NSString stringWithFormat:@"Bluetooth manager state %ld", (long)state]);
    }
}
- (void)stopScan {
    [self.scanTimer invalidate];
    [self.product stopScan];
    if (!self.scanning) return;
    self.scanning = NO;
    if (self.connectionState == 1) [self publishState:2];
    [self emit:@"s2f_ScanEnd" data:@{@"state":@YES}];
}
- (void)scanned:(NSNotification *)notification {
    if (!self.scanning) return;
    for (SearchPeripheral *device in notification.object) {
        NSString *uuid = device.peripheral.identifier.UUIDString;
        if (!uuid) continue;
        NSDictionary *payload = @{@"uuidString":uuid, @"deviceMac":device.macAddress ?: @"", @"deviceName":device.name ?: @"Unknown",
            @"deviceRssi":device.rssi ?: @0, @"connectionState":@(self.connectionState)};
        NSDictionary *previous = self.seen[uuid][@"data"];
        self.seen[uuid] = @{@"data":payload, @"peripheral":device.peripheral};
        if (![previous isEqual:payload]) [self emit:@"s2f_ScanBle" data:payload];
    }
}
- (void)changed:(ProductStatus)state {
    if (self.product.reconnectPaused && (state == ProductStatus_connecting || state == ProductStatus_completed)) {
        [self.product.connect cancel];
        return;
    }
    NSUInteger session = ++self.sessionID;
    self.currentDevice = nil;
    if (state != ProductStatus_completed) {
        [self publishState:stateCode(state)];
        if (state == ProductStatus_disconnected || state == ProductStatus_none || state == ProductStatus_powerOff) {
            if (state == ProductStatus_powerOff) {
                [self stopScan];
                [self.seen removeAllObjects];
            }
            self.pendingOta = nil;
            if (self.otaActive) {
                self.otaActive = NO;
                self.otaID++;
                [self emit:@"s2f_OtaProgress" data:@{@"otaProgress":@(self.otaProgress), @"status":@"failed",
                    @"code":@"DEVICE_DISCONNECTED", @"message":@"Device disconnected during firmware transfer"}];
            }
            if (self.otaStartReply) {
                WXModuleKeepAliveCallback cb = self.otaStartReply;
                self.otaStartReply = nil;
                self.otaID++;
                failure(cb, @"DEVICE_DISCONNECTED", @"Device disconnected during command");
            }
            NSArray *replies = self.pendingReplies.allValues;
            [self.pendingReplies removeAllObjects];
            for (WXModuleKeepAliveCallback reply in replies)
                failure(reply, @"DEVICE_DISCONNECTED", @"Device disconnected during command");
        }
        return;
    }
    [self publishState:3];
    NSString *uuid = self.product.peripheral.identifier.UUIDString;
    CE_SyncPairOKCmd *pair = [CE_SyncPairOKCmd new];
    pair.firstPairStatus = [uuid isEqualToString:self.product.lastConnectUUId] ? 0 : 1;
    CE_SyncTimeCmd *clock = [CE_SyncTimeCmd new];
    clock.absTime = (uint32_t)NSDate.date.timeIntervalSince1970;
    clock.offsetTime = (int32_t)NSTimeZone.localTimeZone.secondsFromGMT;
    clock.format = 1;
    clock.mdFormat = 1;
    // The device consumes acknowledged history. The customer opens reporting
    // after installing its listeners for this connection.
    CE_SensorCmd *sensor = [[CE_SensorCmd alloc] initWith:0];
    CE_SyncHybridCmd *sync = [[CE_SyncHybridCmd alloc] initWithItems:@[pair, clock, sensor]];
    [self.product sendCmdToDevice:sync complete:^(NSError *error) {
        if (error) [self handshakeFailed:session message:error.localizedDescription];
    }];
    // A write ACK can arrive without the corresponding device-info report.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [self handshakeFailed:session message:@"Timed out waiting for device information"];
    });
}
- (void)handshakeFailed:(NSUInteger)session message:(NSString *)message {
    if (session != self.sessionID || self.connectionState != 3 || self.product.status != ProductStatus_completed) return;
    self.product.reconnectPaused = YES;
    self.connectionState = 6;
    [self emit:@"s2f_ConnectState" data:@{@"state":@6, @"code":@"DEVICE_HANDSHAKE_FAILED", @"message":message}];
    [self.product.connect cancel];
    [self.product changeStatus:ProductStatus_disconnected];
}
- (void)received:(NSNotification *)notification {
    [self receiveInfo:notification.userInfo];
}
- (void)receiveInfo:(NSDictionary *)info {
    if (self.product.status != ProductStatus_completed) return;
    K6_DataFuncType type = [info[@"DataType"] integerValue];
    id data = info[@"Data"];
    if (type == DATA_TYPE_DEV_SYNC && [data isKindOfClass:NSArray.class]) {
        for (NSDictionary *child in data) [self receiveInfo:child];
        return;
    }
    if (type == DATA_TYPE_DEVINFO && [data isKindOfClass:NSDictionary.class] && data[@"ID"]) {
        if (self.connectionState != 3 && self.connectionState != 4) return;
        BOOL newlyReady = self.connectionState == 3;
        NSString *uuid = self.product.peripheral.identifier.UUIDString ?: @"";
        NSDictionary *scan = self.seen[uuid][@"data"] ?: self.selectedDevice;
        // Firmware lookup keys use lowercase hexadecimal for the hardware component.
        NSString *version = [NSString stringWithFormat:@"%hd.%x.%hd.%hd.%hd",
            [data[@"ID"] shortValue], [data[@"hardware_id"] unsignedIntValue], [data[@"code_id"] shortValue],
            [data[@"picture_id"] shortValue], [data[@"font_id"] shortValue]];
        self.currentDevice = @{@"deviceId":[data[@"ID"] stringValue], @"uuidString":uuid, @"deviceMac":data[@"macAddr"] ?: @"",
            @"deviceName":scan[@"deviceName"] ?: self.product.peripheral.name ?: @"", @"deviceVersion":version,
            @"deviceType":scan[@"deviceType"] ?: @(-1), @"connectionState":@4};
        if (newlyReady) {
            [self.product saveConnectedUUid];
            [self publishState:4];
            [self emit:@"s2f_ConnectBle" data:self.currentDevice];
        }
        return;
    }
    if (type == DATA_TYPE_OTA_STATUS && [data isKindOfClass:NSDictionary.class]) {
        if (self.pendingOta) [self beginOtaWithStatus:data];
        return;
    }
    CWPublishData(type, data, ^(NSString *event, NSDictionary *payload) {
        [self emit:event data:payload];
    });
}

- (void)send:(NSArray<CE_Cmd *> *)commands method:(NSString *)method callback:(WXModuleKeepAliveCallback)cb {
    NSString *errorCode = nil;
    if ([method isEqualToString:@"f2s_mbi"]) errorCode = @"USER_PROFILE_SYNC_FAILED";
    else if ([method isEqualToString:@"f2s_GestureControl"]) errorCode = @"GESTURE_CONTROL_FAILED";
    else if ([method isEqualToString:@"f2s_CreateBond"]) errorCode = @"CREATE_BOND_FAILED";

    if (!errorCode) {
        // Queue ordinary writes before reporting successful submission.
        for (CE_Cmd *cmd in commands) [self.product sendCmdToDevice:cmd complete:nil];
        success(cb, @YES);
        return;
    }

    // Each of the three ACK-based methods submits one command and owns its reply.
    NSUUID *token = NSUUID.UUID;
    if (!self.pendingReplies) self.pendingReplies = [NSMutableDictionary dictionary];
    self.pendingReplies[token] = [cb copy];
    __weak typeof(self) weakSelf = self;
    [self.product sendCmdToDevice:commands.firstObject complete:^(NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            typeof(self) module = weakSelf;
            WXModuleKeepAliveCallback reply = module.pendingReplies[token];
            if (!reply) return; // Disconnect already completed this call.
            [module.pendingReplies removeObjectForKey:token];
            if (error) failure(reply, errorCode, error.localizedDescription);
            else if ([method isEqualToString:@"f2s_mbi"]) success(reply, @YES);
            else success(reply, @"success");
        });
    }];
}
- (void)execute:(NSDictionary *)options callback:(WXModuleKeepAliveCallback)cb {
    // CoreBluetooth delivers to the main queue for this vendor connector.
    if (!NSThread.isMainThread) { dispatch_async(dispatch_get_main_queue(), ^{ [self execute:options callback:cb]; }); return; }
    if (![options isKindOfClass:NSDictionary.class] || ![options[@"method"] isKindOfClass:NSString.class] ||
        (options[@"params"] && ![options[@"params"] isKindOfClass:NSDictionary.class])) {
        failure(cb, @"INVALID_ARGUMENT", @"Expected method and params"); return;
    }
    NSString *method = options[@"method"];
    NSDictionary *p = options[@"params"] ?: @{};
    if ([method isEqualToString:@"f2s_OpenBle"]) {
        [self initializeProduct];
        [self awaitBluetooth:cb attempts:100];
        return;
    }
    if ([method isEqualToString:@"f2s_ConnectState"]) {
        success(cb, @(self.connectionState)); return;
    }
    if ([method isEqualToString:@"f2s_check_call_permissions"] ||
        [method isEqualToString:@"f2s_isNotificationListenerEnabled"] ||
        [method isEqualToString:@"f2s_openNotificationListenerSettings"] ||
        [method isEqualToString:@"f2s_OpenBp"] ||
        [method isEqualToString:@"f2s_add_alarm"] || [method isEqualToString:@"f2s_alarm_command"] ||
        [method isEqualToString:@"f2s_alarm_setting"] || [method isEqualToString:@"f2s_req_alarm_data"] ||
        [method isEqualToString:@"f2s_Set_Drug_Alarm"]) {
        failure(cb, @"UNSUPPORTED_METHOD", [method stringByAppendingString:@" is unavailable on iOS"]); return;
    }
    if ([method isEqualToString:@"f2s_StopScanBle"]) { [self stopScan]; success(cb, @YES); return; }
    if (!self.product) { failure(cb, @"BLE_NOT_READY", @"Initialize Bluetooth first"); return; }
    BOOL disconnect = [method isEqualToString:@"f2s_DisConnectBle"];
    if (disconnect && p[@"mac"]) {
        NSString *identifier = p[@"mac"];
        if (![identifier isKindOfClass:NSString.class] || !identifier.length) {
            failure(cb, @"INVALID_ARGUMENT", @"Expected the peripheral UUID or device MAC"); return;
        }
        NSUUID *expected = [[NSUUID alloc] initWithUUIDString:identifier];
        NSUUID *active = self.product.peripheral.identifier;
        if (!expected && [identifier rangeOfString:@"^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$"
                                         options:NSRegularExpressionSearch].location == NSNotFound) {
            failure(cb, @"INVALID_ARGUMENT", @"Expected the peripheral UUID or device MAC"); return;
        }
        if (active) {
            NSString *address = self.currentDevice[@"deviceMac"] ?: self.seen[active.UUIDString][@"data"][@"deviceMac"] ?: self.selectedDevice[@"deviceMac"];
            BOOL matches = expected ? [expected isEqual:active] : [identifier.uppercaseString isEqualToString:address.uppercaseString];
            if (!matches) { failure(cb, @"DEVICE_MISMATCH", @"Requested device differs from the current device"); return; }
        }
    }
    if (disconnect || [method isEqualToString:@"f2s_UnbindBle"] || [method isEqualToString:@"f2s_CloseBle"]) {
        [self stopScan];
        self.product.reconnectPaused = YES;
        if ([method isEqualToString:@"f2s_UnbindBle"]) {
            self.selectedDevice = nil;
            self.product.requestedUUID = nil;
            [self.product releaseBind];
        }
        else {
            [self.product.connect cancel];
            [self.product changeStatus:ProductStatus_disconnected];
        }
        success(cb, @YES);
        return;
    }
    if (self.product.state != CBManagerStatePoweredOn) { failure(cb, @"BLE_NOT_READY", @"Bluetooth is not powered on"); return; }
    if ([method isEqualToString:@"f2s_ScanBle"]) {
        [self.scanTimer invalidate];
        [self.seen removeAllObjects];
        self.scanning = YES;
        if (self.connectionState != 3 && self.connectionState != 4) [self publishState:1];
        [self.product startScan];
        if (self.scanning) self.scanTimer = [NSTimer scheduledTimerWithTimeInterval:10 repeats:NO block:^(NSTimer *timer) { [self stopScan]; }];
        success(cb, @YES);
        return;
    }
    if ([method isEqualToString:@"f2s_ConnectBle"] || [method isEqualToString:@"f2s_ReconnectBle"]) {
        NSString *identifier = [p[@"mac"] isKindOfClass:NSString.class] ? p[@"mac"] : nil;
        NSUUID *uuid = identifier ? [[NSUUID alloc] initWithUUIDString:identifier] : nil;
        if (!uuid) { failure(cb, @"INVALID_ARGUMENT", @"iOS requires the scanned uuidString"); return; }
        CBPeripheral *active = self.product.peripheral;
        if (active && active.state != CBPeripheralStateDisconnected) {
            if (!self.product.reconnectPaused && [active.identifier isEqual:uuid] && active.state != CBPeripheralStateDisconnecting) {
                // A reloaded JS listener can reclaim the ready connection using its actual identity.
                if (active.state == CBPeripheralStateConnected && self.connectionState == 4 &&
                    [self.currentDevice[@"uuidString"] isEqualToString:uuid.UUIDString]) {
                    [self emit:@"s2f_ConnectBle" data:self.currentDevice];
                }
                success(cb, @YES);
                return;
            }
            failure(cb, @"DEVICE_BUSY", @"Wait for the active device to disconnect"); return;
        }
        [self stopScan];
        NSString *name = p[@"devName"] ?: p[@"name"];
        NSDictionary *discovery = self.seen[uuid.UUIDString];
        self.selectedDevice = discovery[@"data"] ?: @{
            @"deviceName":[name isKindOfClass:NSString.class] ? name : @"",
            @"deviceType":[p[@"deviceType"] isKindOfClass:NSNumber.class] ? p[@"deviceType"] : @(-1)
        };
        self.product.requestedUUID = uuid.UUIDString;
        self.product.reconnectPaused = NO;
        CBPeripheral *scanned = discovery[@"peripheral"];
        if (scanned && [method isEqualToString:@"f2s_ConnectBle"])
            [self.product connect:scanned];
        else
            [self.product.connect reconnectWithUUid:uuid.UUIDString];
        if (![self.product.peripheral.identifier isEqual:uuid]) { failure(cb, @"DEVICE_NOT_FOUND", @"Scan for the device again"); return; }
        [self.product changeStatus:ProductStatus_connecting];
        success(cb, @YES);
        return;
    }
    NSError *error = nil;
    BOOL ota = [method isEqualToString:@"f2s_startOta"];
    NSArray *commands = ota ? nil : CWCommands(method, p, &error);
    if (!ota && !commands) { failure(cb, error.domain, error.localizedDescription); return; }
    if (self.connectionState != 4 || self.product.status != ProductStatus_completed) { failure(cb, @"DEVICE_NOT_CONNECTED", @"Wait for device information first"); return; }
    if (self.pendingOta || self.otaActive || (ota && self.pendingReplies.count)) { failure(cb, @"DEVICE_BUSY", @"A device command is in progress"); return; }
    if (ota) {
        if (![p[@"filePath"] isKindOfClass:NSString.class] || ![p[@"newVersion"] isKindOfClass:NSString.class] || ![p[@"oldVersion"] isKindOfClass:NSString.class]) {
            failure(cb, @"INVALID_ARGUMENT", @"filePath, newVersion and oldVersion are required"); return;
        }
        self.pendingOta = p;
        self.otaStartReply = cb;
        NSUInteger token = ++self.otaID;
        [self.product sendCmdToDevice:[CE_RequestOTAStatusCmd new] complete:^(NSError *statusError) {
            if (statusError) [self rejectOtaStatus:token message:statusError.localizedDescription code:@"OTA_STATUS_ERROR"];
        }];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            [self rejectOtaStatus:token message:@"Timed out waiting for device OTA status" code:@"OTA_STATUS_TIMEOUT"];
        });
        return;
    }
    [self send:commands method:method callback:cb];
}
- (void)rejectOtaStatus:(NSUInteger)token message:(NSString *)message code:(NSString *)code {
    if (!self.pendingOta || token != self.otaID) return;
    WXModuleKeepAliveCallback cb = self.otaStartReply;
    self.pendingOta = nil;
    self.otaStartReply = nil;
    failure(cb, code, message);
}
- (void)beginOtaWithStatus:(NSDictionary *)report {
    NSUInteger token = self.otaID;
    WXModuleKeepAliveCallback cb = self.otaStartReply;
    NSDictionary *p = self.pendingOta;
    self.pendingOta = nil;
    self.otaStartReply = nil;
    if (!report[@"otaStatus"] || !report[@"file_pos"] || !report[@"file_crc16"] || !report[@"file_size"] ||
        [report[@"file_pos"] unsignedIntegerValue] > [report[@"file_size"] unsignedIntegerValue] ||
        [report[@"otaStatus"] unsignedIntegerValue] > 1) {
        failure(cb, @"OTA_STATUS_ERROR", @"Device is not ready for firmware transfer"); return;
    }
    NSString *path = p[@"filePath"];
    if ([path hasPrefix:@"file://"]) path = [NSURL URLWithString:path].path;
    NSData *image = [path isAbsolutePath] ? [NSData dataWithContentsOfFile:path options:NSDataReadingMappedIfSafe error:nil] : nil;
    if (!validImage(image)) { failure(cb, @"OTA_FILE_ERROR", @"Invalid firmware file or local path"); return; }
    NSMutableDictionary *status = [report mutableCopy];
    status[@"OTA_STATUS"] = report[@"otaStatus"];
    CE_SendOtaDataCmd *cmd = [[CE_SendOtaDataCmd alloc] initWithData:image otaStatusInfo:@{@"Data":status}
        deviceInfo:@{@"oldVersion":p[@"oldVersion"], @"newVersion":p[@"newVersion"]} complteProgress:^(CGFloat rate) {
            if (!self.otaActive || self.otaID != token) return;
            self.otaProgress = (NSInteger)(rate * 100);
            [self emit:@"s2f_OtaProgress" data:@{@"otaProgress":@(self.otaProgress), @"status":@"transferring"}];
        }];
    if (!cmd) { failure(cb, @"OTA_FILE_ERROR", @"Firmware validation failed"); return; }
    self.otaActive = YES;
    self.otaProgress = 0;
    [self.product sendCmdToDevice:cmd complete:^(NSError *error) {
        if (!self.otaActive || self.otaID != token) return;
        self.otaActive = NO;
        if (error) {
            [self emit:@"s2f_OtaProgress" data:@{@"otaProgress":@(self.otaProgress), @"status":@"failed",
                @"code":@"OTA_TRANSFER_FAILED", @"message":error.localizedDescription}];
        } else {
            [self emit:@"s2f_OtaProgress" data:@{@"otaProgress":@100, @"status":@"sent"}];
        }
    }];
    success(cb, @YES);
}
@end
