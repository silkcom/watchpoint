#import <Cocoa/Cocoa.h>
#include <crt_externs.h>
#include <stdatomic.h>
#include "include/capi/cef_app_capi.h"
#include "include/cef_application_mac.h"

@interface WatchpointApplication : NSApplication <CefAppProtocol>
@property(getter=isHandlingSendEvent) BOOL handlingSendEvent;
@end
@implementation WatchpointApplication
- (void)sendEvent:(NSEvent *)event {
    BOOL previous = self.handlingSendEvent;
    self.handlingSendEvent = YES;
    [super sendEvent:event];
    self.handlingSendEvent = previous;
}
@end

static NSWindow *window;
static cef_browser_t *pages[2];
static int live;
@interface CloseDelegate : NSObject <NSWindowDelegate>
@end
@implementation CloseDelegate
- (BOOL)windowShouldClose:(NSWindow *)sender {
    for (int i = 0; i < 2; i++) {
        if (!pages[i]->is_valid(pages[i])) continue;
        cef_browser_host_t *host = pages[i]->get_host(pages[i]);
        host->close_browser(host, 1);
        host->base.release(&host->base);
    }
    return NO;
}
@end

static atomic_int references;
static void retain_client(cef_base_ref_counted_t *self) { references++; }
static int release_client(cef_base_ref_counted_t *self) { references--; return 0; }
static int one(cef_base_ref_counted_t *self) { return references == 1; }
static int some(cef_base_ref_counted_t *self) { return references > 0; }
#define BASE(type) {sizeof(type), retain_client, release_client, one, some}
static void closed(cef_life_span_handler_t *self, cef_browser_t *browser) {
    if (!--live) cef_quit_message_loop();
}
static cef_life_span_handler_t *lifespan(cef_client_t *self) {
    static cef_life_span_handler_t handler = {.base = BASE(cef_life_span_handler_t), .on_before_close = closed};
    handler.base.add_ref(&handler.base);
    return &handler;
}
static cef_client_t client = {.base = BASE(cef_client_t), .get_life_span_handler = lifespan};

bool wp_open(void) {
    [WatchpointApplication sharedApplication];
    if (!cef_api_hash(CEF_API_VERSION, 0)) return false;
    cef_main_args_t args = {*_NSGetArgc(), *_NSGetArgv()};
    const char *profile = getenv("WP_PROFILE"), *port = getenv("WP_PORT");
    if (!profile || !port || *profile != '/') return false;
    cef_settings_t settings = {.size = sizeof(settings), .no_sandbox = 1, .remote_debugging_port = atoi(port)};
    if (settings.remote_debugging_port < 1024 || settings.remote_debugging_port > 65535) return false;
    cef_string_utf8_to_utf16(profile, strlen(profile), &settings.root_cache_path);
    int ok = cef_initialize(&args, &settings, NULL, NULL);
    cef_string_clear(&settings.root_cache_path);
    if (!ok) return false;
    window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1100, 680)
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable | NSWindowStyleMaskClosable
        backing:NSBackingStoreBuffered defer:NO];
    window.title = @"Watchpoint";
    [window center];
    return true;
}

bool wp_embed(int side) {
    NSView *pane = [[NSView alloc] initWithFrame:NSMakeRect(side * 550, 0, 550, 680)];
    pane.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable | (side ? NSViewMinXMargin : NSViewMaxXMargin);
    [window.contentView addSubview:pane];
    cef_window_info_t info = {.size = sizeof(info), .parent_view = pane, .bounds = {0,0,550,680}, .runtime_style = CEF_RUNTIME_STYLE_ALLOY};
    cef_request_context_settings_t config = {.size = sizeof(config)};
    cef_request_context_t *context = cef_request_context_create_context(&config, NULL);
    if (!context) return false;
    cef_browser_settings_t settings = {.size = sizeof(settings)};
    cef_string_t url = {};
    const char *start = side ? "about:blank#reader" : "about:blank#author";
    cef_string_utf8_to_utf16(start, strlen(start), &url);
    // CEF consumes a reference to both the context and the client.
    client.base.add_ref(&client.base);
    pages[side] = cef_browser_host_create_browser_sync(&info, &client, &url, &settings, NULL, context);
    cef_string_clear(&url);
    if (!pages[side]) return false;
    live++;
    return true;
}

uint8_t wp_run(void) {
    CloseDelegate *delegate = [CloseDelegate new];
    window.delegate = delegate;
    [window makeKeyAndOrderFront:nil];
    [NSApp activateIgnoringOtherApps:YES];
    cef_run_message_loop();
    for (int i = 0; i < 2; i++) pages[i]->base.release(&pages[i]->base);
    window.delegate = nil;
    [delegate release];
    cef_shutdown();
    return 0;
}
