#import <Cocoa/Cocoa.h>
#include <crt_externs.h>
#include <stdatomic.h>
#include <fcntl.h>
#include <sys/stat.h>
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
static int live, panelHeight;
static NSTextField *summary, *notes;
static NSButton *author, *reader, *advance;
static bool submitted, ending;

@interface CloseDelegate : NSObject <NSWindowDelegate>
@end
@implementation CloseDelegate
- (void)advance:(id)sender {
    if (!advance.enabled) return;
    submitted = true;
    advance.enabled = NO;
}
- (BOOL)windowShouldClose:(NSWindow *)sender {
    ending = true;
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
    browser->base.release(&browser->base);
    live--;
}
static cef_life_span_handler_t *lifespan(cef_client_t *self) {
    static cef_life_span_handler_t handler = {.base = BASE(cef_life_span_handler_t), .on_before_close = closed};
    handler.base.add_ref(&handler.base);
    return &handler;
}
static double zoom;
static void loaded(cef_load_handler_t *self, cef_browser_t *browser, cef_frame_t *frame, int status) {
    if (frame->is_main(frame)) {
        cef_browser_host_t *host = browser->get_host(browser);
        host->set_zoom_level(host, log(zoom)/log(1.2));
        host->base.release(&host->base);
    }
    frame->base.release(&frame->base);
    browser->base.release(&browser->base);
}
static cef_load_handler_t *loads(cef_client_t *self) {
    static cef_load_handler_t handler = {.base = BASE(cef_load_handler_t), .on_load_end = loaded};
    handler.base.add_ref(&handler.base);
    return &handler;
}
static cef_client_t client = {.base = BASE(cef_client_t), .get_life_span_handler = lifespan, .get_load_handler = loads};

bool wp_open(void) { @autoreleasepool {
    [WatchpointApplication sharedApplication];
    if (!cef_api_hash(CEF_API_VERSION, 0)) return false;
    // Test profiles must never use the login keychain or inherit arbitrary switches.
    static char *argv[] = {NULL, "--use-mock-keychain", "--password-store=basic", NULL};
    argv[0] = (*_NSGetArgv())[0];
    cef_main_args_t args = {3, argv};
    const char *profile = getenv("WP_PROFILE"), *port = getenv("WP_PORT");
    if (!profile || !port || *profile != '/') return false;
    struct stat st;
    if (lstat(profile, &st) || !S_ISDIR(st.st_mode) || st.st_uid != getuid() || (st.st_mode & 077)) return false;
    NSArray *contents = [[NSFileManager defaultManager] contentsOfDirectoryAtPath:
        [NSString stringWithUTF8String:profile] error:nil];
    if (!contents || contents.count) return false;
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
    panelHeight = getenv("WP_PANEL") ? 184 : 0;
    window.contentMinSize = NSMakeSize(760, 520);
    window.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
    const char *scale = getenv("WP_ZOOM");
    zoom = scale ? atof(scale) : panelHeight ? 0.48 : 1;
    if (!(zoom >= 0.25 && zoom <= 2)) return false;
    [window center];
    return true;
} }
bool wp_embed(int side) { @autoreleasepool {
    NSView *pane = [[NSView alloc] initWithFrame:NSMakeRect(side * 550, panelHeight, 550, 680-panelHeight)];
    pane.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable | (side ? NSViewMinXMargin : NSViewMaxXMargin);
    [window.contentView addSubview:pane];
    cef_window_info_t info = {.size = sizeof(info), .parent_view = pane, .bounds = {0,0,550,680-panelHeight}, .runtime_style = CEF_RUNTIME_STYLE_ALLOY};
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
    [pane release];
    live++;
    return true;
} }
static CloseDelegate *delegate;
static void add(NSView *view, int x, int y, int w, int h, NSUInteger mask) {
    view.frame = NSMakeRect(x, y, w, h);
    view.autoresizingMask = mask;
    [window.contentView addSubview:view];
}

static void start(void) {
    delegate = [CloseDelegate new];
    window.delegate = delegate;
    if (panelHeight) {
        summary = [NSTextField wrappingLabelWithString:@"Running…"];
        summary.selectable = YES;
        notes = [NSTextField textFieldWithString:@""];
        notes.placeholderString = @"Optional note";
        NSString *left = [NSProcessInfo processInfo].environment[@"WP_LEFT"] ?: @"author";
        NSString *right = [NSProcessInfo processInfo].environment[@"WP_RIGHT"] ?: @"reader";
        author = [NSButton checkboxWithTitle:([left isEqual:@"author"] ? @"Author" : left) target:nil action:NULL];
        reader = [NSButton checkboxWithTitle:([right isEqual:@"reader"] ? @"Reader" : right) target:nil action:NULL];
        advance = [NSButton buttonWithTitle:@"Next" target:delegate action:@selector(advance:)];
        advance.enabled = NO;
        add(summary, 18, 52, 1064, 122, NSViewWidthSizable);
        add(notes, 18, 16, 604, 24, NSViewWidthSizable);
        add([NSTextField labelWithString:@"Screenshot"], 640, 18, 86, 20, NSViewMinXMargin);
        add(author, 726, 18, 130, 20, NSViewMinXMargin);
        add(reader, 856, 18, 130, 20, NSViewMinXMargin);
        add(advance, 988, 10, 100, 36, NSViewMinXMargin);
        fcntl(STDIN_FILENO, F_SETFL, O_NONBLOCK);
    }
    [NSApp finishLaunching];
    [window orderFront:nil];
}

void wp_progress(const uint8_t *text, size_t len) {
    summary.stringValue = [[[NSString alloc] initWithBytes:text length:len encoding:NSUTF8StringEncoding] autorelease];
}
void wp_show(const uint8_t *text, size_t len) {
    wp_progress(text, len);
    notes.stringValue = @"";
    author.state = reader.state = NSControlStateValueOff;
    advance.enabled = YES;
    if (!getenv("WP_VERIFY")) return;
    static int stop;
    if (!stop++) {
        [window setContentSize:NSMakeSize(1050, 660)];
        for (int i = 0; i < 2; i++) {
            NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeMouseMoved
                location:NSMakePoint(260+i*525, 400) modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime
                windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:0 pressure:0];
            [NSApp sendEvent:event];
        }
        notes.stringValue = @"Inspect draft preview";
        [reader performClick:nil];
    }
    [advance performSelector:@selector(performClick:) withObject:nil afterDelay:0.5];
}

// 0 end, 1 checkpoint, 2 + selection bits Next, 255 invalid input.
uint8_t wp_poll(uint8_t *buf, size_t cap, uint64_t *len) {
    if (!delegate) @autoreleasepool { start(); }
    *len = 0;
    while (!ending && live == 2) @autoreleasepool {
        cef_do_message_loop_work();
        if (submitted) {
            submitted = false;
            NSData *data = [notes.stringValue dataUsingEncoding:NSUTF8StringEncoding];
            if (data.length > cap) return 255;
            [data getBytes:buf length:data.length];
            *len = data.length;
            summary.stringValue = @"Running…";
            return 2 + author.state + 2 * reader.state;
        }
        if (panelHeight) {
            if (*len == cap) return 255;
            ssize_t n = read(STDIN_FILENO, buf + *len, cap - *len);
            if (!n) return *len ? 255 : 0;
            if (n < 0 && errno != EAGAIN && errno != EINTR) return 255;
            if (n > 0) {
                if (advance.enabled) return 255;
                *len += n;
                if (buf[*len-1] == '\n') return 1;
            }
        }
        usleep(8000);
    }
    return 0;
}

bool wp_reply(const uint8_t *text, size_t len) {
    return fwrite(text, 1, len, stdout) == len && putchar('\n') != EOF && fflush(stdout) == 0;
}

void wp_close(void) {
    window.delegate = nil;
    for (int i=0; i<2; i++) {
        cef_browser_host_t *host = pages[i]->get_host(pages[i]);
        if (!host) continue;
        host->close_browser(host, 1);
        host->base.release(&host->base);
    }
    for (int i = 0; live && i < 80; i++) @autoreleasepool { cef_do_message_loop_work(); usleep(8000); }
    for (int i = 0; i < 2; i++) pages[i]->base.release(&pages[i]->base);
    [delegate release];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0), ^{
        fprintf(stderr, "CEF shutdown timed out\n");
        _exit(75);
    });
    cef_shutdown();
}
