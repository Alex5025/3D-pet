#import <Cocoa/Cocoa.h>
#import <Carbon/Carbon.h>
#include <node_api.h>

// AppKit 可能在 Command 仍按住時吃掉 keyUp。只補送本程式視窗的 ⌘Q 放開事件，
// 讓 Electron 取消長按計時，不監聽其他程式，也不重送 keyDown。
static id monitor;

static void removeMonitor(void *data) {
  if (monitor) [NSEvent removeMonitor:monitor];
  monitor = nil;
}

NAPI_MODULE_INIT() {
  monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyUp handler:^NSEvent *(NSEvent *event) {
    if (event.window && (event.modifierFlags & NSEventModifierFlagCommand)
        && (event.keyCode == kVK_ANSI_Q || [event.charactersIgnoringModifiers.lowercaseString isEqualToString:@"q"])) {
      [event.window sendEvent:event];
      return nil;
    }
    return event;
  }];
  napi_add_env_cleanup_hook(env, removeMonitor, NULL);
  return exports;
}
