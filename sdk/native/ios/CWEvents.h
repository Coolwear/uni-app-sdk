#import <BluetoothLibrary/FuncType.h>

typedef void (^CWEmit)(NSString *event, NSDictionary *data);
void CWPublishData(K6_DataFuncType type, id data, CWEmit emit);
