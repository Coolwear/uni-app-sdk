#import <BluetoothLibrary/CE_Cmd.h>

/** Build one or more commands in the order required by the device. */
NSArray<CE_Cmd *> *CWCommands(NSString *method, NSDictionary *params, NSError **error);
