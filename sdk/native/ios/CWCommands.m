#import "CWCommands.h"
#import <BluetoothLibrary/BluetoothLibrary.h>
#import <BluetoothLibrary/CE_GestureCmd.h>
#include <math.h>

static BOOL number(NSDictionary *p, NSString *key, long long min, long long max) {
    id value = p[key];
    if (![value isKindOfClass:NSNumber.class]) return NO;
    double n = [value doubleValue];
    return n >= min && n <= max && n == trunc(n);
}

static BOOL window(NSDictionary *p) {
    return number(p, @"switchFlag", 0, 1) && number(p, @"startHour", 0, 23) &&
           number(p, @"endHour", 0, 23) && number(p, @"startMin", 0, 59) && number(p, @"endMin", 0, 59);
}

NSArray<CE_Cmd *> *CWCommands(NSString *method, NSDictionary *p, NSError **error) {
    *error = [NSError errorWithDomain:@"INVALID_ARGUMENT" code:1 userInfo:@{NSLocalizedDescriptionKey: [@"Invalid parameters for " stringByAppendingString:method]}];
    if ([method isEqualToString:@"f2s_mbi"]) {
        if (!number(p, @"sex", 0, 1) || !number(p, @"age", 0, 255) || !number(p, @"weight", 1, 255) ||
            !number(p, @"height", 1, 255) || (p[@"userId"] && !number(p, @"userId", 0, UINT32_MAX))) return nil;
        CE_SyncUserInfoCmd *cmd = [CE_SyncUserInfoCmd new];
        cmd.userId = [p[@"userId"] unsignedIntValue];
        cmd.sex = [p[@"sex"] unsignedCharValue];
        cmd.age = [p[@"age"] unsignedCharValue];
        cmd.weight = [p[@"weight"] unsignedCharValue];
        cmd.height = [p[@"height"] unsignedCharValue];
        return @[cmd];
    }
    if ([method isEqualToString:@"f2s_OpenHeartRate"] || [method isEqualToString:@"f2s_OpenO2"] ||
        [method isEqualToString:@"f2s_OpenStress"] || [method isEqualToString:@"f2s_OpenHRV"] ||
        [method isEqualToString:@"f2s_FindDevice"] ||
        [method isEqualToString:@"f2s_SetDataSwitch"]) {
        if (!number(p, @"open", 0, 1)) return nil;
        uint8_t open = [p[@"open"] unsignedCharValue];
        if ([method isEqualToString:@"f2s_SetDataSwitch"]) return @[[[CE_SensorCmd alloc] initWith:open]];
        if ([method isEqualToString:@"f2s_FindDevice"]) return @[[[YD_SyncFindDevCmd alloc] initWithOnoff:open]];
        if ([method isEqualToString:@"f2s_OpenHeartRate"]) {
            CE_SyncHeartRateCmd *cmd = [CE_SyncHeartRateCmd new];
            cmd.status = open;
            return @[cmd];
        }
        if ([method isEqualToString:@"f2s_OpenO2"]) {
            CE_SyncHeartO2Cmd *cmd = [CE_SyncHeartO2Cmd new];
            cmd.status = open;
            return @[cmd];
        }
        if ([method isEqualToString:@"f2s_OpenHRV"]) {
            CE_SyncRRIHRVCmd *cmd = [CE_SyncRRIHRVCmd new];
            cmd.status = open;
            return @[cmd];
        }
        CE_SyncHRVCmd *cmd = [CE_SyncHRVCmd new];
        cmd.status = open;
        return @[cmd];
    }
    if ([method isEqualToString:@"f2s_AutoMonitor"]) {
        if (!number(p, @"autoHrOpen", 0, 1) || !number(p, @"autoSpo2Open", 0, 1) || !number(p, @"timeInterval", 0, 255)) return nil;
        YD_SyncAutoHeartCmd *cmd = [YD_SyncAutoHeartCmd new];
        cmd.onoff = [p[@"autoHrOpen"] boolValue];
        cmd.O2_onoff = [p[@"autoSpo2Open"] boolValue];
        cmd.hr24hOnoff = 1;
        cmd.time = [p[@"timeInterval"] unsignedCharValue];
        return @[cmd];
    }
    if ([method isEqualToString:@"f2s_GestureControl"]) {
        if (!number(p, @"controlType", 0, 5)) return nil;
        CE_GestureCmd *cmd = [CE_GestureCmd new];
        cmd.type = [p[@"controlType"] integerValue];
        return @[cmd];
    }
    if ([method isEqualToString:@"f2s_onOff_msg_switch"] || [method isEqualToString:@"f2s_call_notification"] ||
        [method isEqualToString:@"f2s_take_photo"]) {
        if (!number(p, @"isOpen", 0, 1)) return nil;
        BOOL open = [p[@"isOpen"] boolValue];
        if ([method isEqualToString:@"f2s_take_photo"]) {
            CE_SendPhotoCmd *cmd = [CE_SendPhotoCmd new];
            cmd.onoff = open;
            return @[cmd];
        }
        if ([method isEqualToString:@"f2s_call_notification"]) {
            YD_SyncCallAlarmCmd *cmd = [YD_SyncCallAlarmCmd new];
            cmd.onoff = open;
            return @[cmd];
        }
        CE_SyncWatchMenuCmd *cmd = [CE_SyncWatchMenuCmd new];
        cmd.allSwitch = cmd.qq = cmd.wechat = cmd.email = cmd.facebook = cmd.twitter = open;
        cmd.whatsapp = cmd.instagram = cmd.skype = cmd.linkedIn = cmd.line = cmd.other = open;
        return @[cmd];
    }
    if ([method isEqualToString:@"f2s_CreateBond"]) {
        CE_SystemPairCmd *cmd = [CE_SystemPairCmd new];
        cmd.onoff = 1;
        return @[cmd];
    }
    if ([method isEqualToString:@"f2s_shut_down"]) return @[[CE_CloseCmd new]];
    if ([method isEqualToString:@"f2s_app_sport_cmd"]) {
        if (!number(p, @"sportType", 0, 255) || !number(p, @"sportStatus", 0, 255) ||
            (p[@"time"] && !number(p, @"time", 0, INT32_MAX)) || (p[@"distance"] && !number(p, @"distance", 0, INT32_MAX))) return nil;
        YD_SyncSportCmd *cmd = [YD_SyncSportCmd new];
        cmd.type = [p[@"sportType"] unsignedCharValue];
        cmd.status = [p[@"sportStatus"] unsignedCharValue];
        cmd.time = [p[@"time"] intValue];
        cmd.distance = [p[@"distance"] intValue];
        return @[cmd];
    }
    if ([method isEqualToString:@"f2s_Set_Sedentary_Reminder"]) {
        if (!window(p) || !number(p, @"repeat", -128, 255)) return nil;
        return @[[[CE_SyncLongSitRemindCmd alloc] initWithOnoff:[p[@"switchFlag"] integerValue] weekRepeatDay:([p[@"repeat"] integerValue] & 0x7F)
            startHour:[p[@"startHour"] integerValue] startMinute:[p[@"startMin"] integerValue] endHour:[p[@"endHour"] integerValue] endMinute:[p[@"endMin"] integerValue]]];
    }
    if ([method isEqualToString:@"f2s_Set_Drink_Remind"]) {
        if (!window(p) || !number(p, @"interval", 0, 180)) return nil;
        NSArray *minutes = @[@30, @60, @120, @180];
        NSUInteger level = [p[@"interval"] unsignedIntegerValue];
        if (level > 3) level = [minutes indexOfObject:p[@"interval"]];
        if (level == NSNotFound) return nil;
        return @[[[YD_SyncDrinkAlarmCmd alloc] initWithOnoff:[p[@"switchFlag"] integerValue] startHour:[p[@"startHour"] integerValue]
            startMintue:[p[@"startMin"] integerValue] endHour:[p[@"endHour"] integerValue] endMinute:[p[@"endMin"] integerValue] intervalLevel:level]];
    }
    *error = [NSError errorWithDomain:@"UNSUPPORTED_METHOD" code:2 userInfo:@{NSLocalizedDescriptionKey:method}];
    return nil;
}
