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
typedef struct {
    cef_browser_t *browser;
    NSView *pane;
    int identifier;
    bool selected;
} Role;
static Role *roles;
static NSArray<NSString *> *names;
static NSTabView *tabs;
static int right = 1;
int wp_count(void) { return (int)names.count; }
static int live, panelHeight;
static NSTextField *summary, *notes;
static NSButton *author, *reader, *advance, *resume;
static bool continuous, pauseRequested;
static bool submitted, ending;

bool wp_selected(int slot) { return roles[slot].selected; }
static NSString *label(int i) {
    NSString *name = names[i];
    if ([name isEqual:@"author"]) name = @"Author";
    if ([name isEqual:@"reader"]) name = @"Reader";
    return roles[i].browser ? name : [name stringByAppendingString:@" (closed)"];
}
static void refresh(void) {
    author.title = label(0);
    author.enabled = roles[0].browser != NULL;
    author.state = roles[0].selected;
    if (wp_count() > 1) {
        reader.title = label(right);
        reader.enabled = roles[right].browser != NULL;
        reader.state = roles[right].selected;
    }
}
@interface CloseDelegate : NSObject <NSWindowDelegate, NSTabViewDelegate>
@end
@implementation CloseDelegate
- (void)capture:(NSButton *)sender {
    roles[sender == author ? 0 : right].selected = sender.state == NSControlStateValueOn;
}
- (void)tabView:(NSTabView *)view didSelectTabViewItem:(NSTabViewItem *)item {
    roles[right].pane.hidden = YES;
    right = [item.identifier intValue];
    roles[right].pane.hidden = NO;
    refresh();
}
- (void)advance:(id)sender {
    NSEvent *event = NSApp.currentEvent;
    if (event.type == NSEventTypeLeftMouseUp && event.clickCount > 1) return;
    if (event.type == NSEventTypeKeyDown && event.isARepeat) return;
    if (!advance.enabled) {
        if (sender == resume && continuous) {
            pauseRequested = true;
            resume.enabled = NO;
        }
        return;
    }
    continuous = sender == resume;
    resume.title = @"Pause at next";
    resume.enabled = continuous;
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
static int popup(cef_life_span_handler_t *self, cef_browser_t *browser, cef_frame_t *frame,
                 int popup_id, const cef_string_t *url, const cef_string_t *name,
                 cef_window_open_disposition_t disposition, int gesture,
                 const cef_popup_features_t *features, cef_window_info_t *info,
                 cef_client_t **client, cef_browser_settings_t *settings,
                 cef_dictionary_value_t **extra, int *no_access) {
    window.title = @"Watchpoint — Popup blocked (unsupported)";
    frame->base.release(&frame->base);
    browser->base.release(&browser->base);
    return 1;
}
// A page close must tear down only its CEF view, never the shared window.
static int close_page(cef_life_span_handler_t *self, cef_browser_t *browser) {
    cef_browser_host_t *host = browser->get_host(browser);
    NSView *view = host->get_window_handle(host);
    dispatch_async(dispatch_get_main_queue(), ^{ [view removeFromSuperview]; });
    host->base.release(&host->base);
    browser->base.release(&browser->base);
    return 1;
}
static void closed(cef_life_span_handler_t *self, cef_browser_t *browser) {
    for (int i = 0; i < wp_count(); i++) {
        Role *role = &roles[i];
        if (role->identifier != browser->get_identifier(browser)) continue;
        role->browser->base.release(&role->browser->base);
        role->browser = NULL;
        role->selected = false;
        if (tabs && i) [tabs tabViewItemAtIndex:i-1].label = label(i);
        NSTextField *message = [NSTextField labelWithString:label(i)];
        message.frame = NSMakeRect(16, 16, 300, 24);
        [role->pane addSubview:message];
        refresh();
        break;
    }
    browser->base.release(&browser->base);
    live--;
}
static cef_life_span_handler_t *lifespan(cef_client_t *self) {
    static cef_life_span_handler_t handler = {.base = BASE(cef_life_span_handler_t), .on_before_popup = popup, .do_close = close_page, .on_before_close = closed};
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
    NSDictionary *env = [NSProcessInfo processInfo].environment;
    names = [([env[@"WP_ROLES"] componentsSeparatedByString:@","] ?:
        @[env[@"WP_LEFT"] ?: @"author", env[@"WP_RIGHT"] ?: @"reader"]) retain];
    roles = calloc(names.count, sizeof(Role));
    if (!roles) return false;
    if (names.count > 2) {
        tabs = [[NSTabView alloc] initWithFrame:NSMakeRect(550, panelHeight, 550, 680-panelHeight)];
        tabs.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable | NSViewMinXMargin;
        [window.contentView addSubview:tabs];
    }
    [window center];
    return true;
} }
bool wp_embed(int side) { @autoreleasepool {
    int width = wp_count() == 1 ? 1100 : 550;
    NSView *pane = [[NSView alloc] initWithFrame:NSMakeRect(side ? 550 : 0, panelHeight, width, 680-panelHeight)];
    roles[side].pane = pane;
    pane.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    if (tabs && side) {
        NSTabViewItem *item = [[[NSTabViewItem alloc] initWithIdentifier:@(side)] autorelease];
        item.label = names[side];
        // Keep CEF attached to its window even when the tab is inactive.
        pane.frame = [tabs convertRect:tabs.contentRect toView:window.contentView];
        pane.hidden = side != right;
        [tabs addTabViewItem:item];
    }
    if (wp_count() > 1) pane.autoresizingMask |= side ? NSViewMinXMargin : NSViewMaxXMargin;
    [window.contentView addSubview:pane];
    cef_window_info_t info = {.size = sizeof(info), .parent_view = pane, .bounds = {0,0,pane.bounds.size.width,pane.bounds.size.height}, .runtime_style = CEF_RUNTIME_STYLE_ALLOY};
    cef_request_context_settings_t config = {.size = sizeof(config)};
    cef_request_context_t *context = cef_request_context_create_context(&config, NULL);
    if (!context) return false;
    cef_browser_settings_t settings = {.size = sizeof(settings)};
    cef_string_t url = {};
    const char *start = side > 1 ? [NSString stringWithFormat:@"about:blank#role%d", side].UTF8String : side ? "about:blank#reader" : "about:blank#author";
    cef_string_utf8_to_utf16(start, strlen(start), &url);
    // CEF consumes a reference to both the context and the client.
    client.base.add_ref(&client.base);
    roles[side].browser = cef_browser_host_create_browser_sync(&info, &client, &url, &settings, NULL, context);
    cef_string_clear(&url);
    if (!roles[side].browser) return false;
    roles[side].identifier = roles[side].browser->get_identifier(roles[side].browser);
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
        author = [NSButton checkboxWithTitle:@"" target:delegate action:@selector(capture:)];
        reader = [NSButton checkboxWithTitle:@"" target:delegate action:@selector(capture:)];
        reader.hidden = wp_count() == 1;
        tabs.delegate = delegate;
        refresh();
        advance = [NSButton buttonWithTitle:@"Next" target:delegate action:@selector(advance:)];
        resume = [NSButton buttonWithTitle:@"Continue" target:delegate action:@selector(advance:)];
        resume.enabled = NO;
        advance.enabled = NO;
        add(summary, 18, 52, 1064, 122, NSViewWidthSizable);
        add(notes, 18, 16, 474, 24, NSViewWidthSizable);
        add([NSTextField labelWithString:@"Screenshot"], 510, 18, 86, 20, NSViewMinXMargin);
        add(author, 596, 18, 130, 20, NSViewMinXMargin);
        add(reader, 726, 18, 130, 20, NSViewMinXMargin);
        add(resume, 856, 10, 130, 36, NSViewMinXMargin);
        add(advance, 988, 10, 100, 36, NSViewMinXMargin);
        fcntl(STDIN_FILENO, F_SETFL, O_NONBLOCK);
    }
    [NSApp finishLaunching];
    [window orderFront:nil];
}

void wp_progress(const uint8_t *text, size_t len) { @autoreleasepool {
    summary.stringValue = [[[NSString alloc] initWithBytes:text length:len encoding:NSUTF8StringEncoding] autorelease];
} }
bool wp_running(const uint8_t *text, size_t len) { @autoreleasepool {
    if (pauseRequested) return false;
    continuous = true;
    resume.title = @"Pause at next";
    resume.enabled = YES;
    wp_progress(text, len);
    return true;
} }
// Resizing may autorelease CEF views. Drain before the next page close.
void wp_show(const uint8_t *text, size_t len) { @autoreleasepool {
    wp_progress(text, len);
    notes.stringValue = @"";
    for (int i = 0; i < wp_count(); i++) roles[i].selected = false;
    refresh();
    pauseRequested = false;
    resume.title = @"Continue";
    resume.enabled = YES;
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
        if (tabs) [tabs selectTabViewItemAtIndex:1];
        [(wp_count() > 1 ? reader : author) performClick:nil];
    }
    [advance performSelector:@selector(performClick:) withObject:nil afterDelay:0.5];
} }

// 0 end, 1 checkpoint, 2 Next, 6 Continue, 255 invalid input.
uint8_t wp_poll(uint8_t *buf, size_t cap, uint64_t *len) {
    if (!delegate) @autoreleasepool { start(); }
    *len = 0;
    while (!ending && (panelHeight || live)) @autoreleasepool {
        cef_do_message_loop_work();
        if (submitted) {
            submitted = false;
            NSData *data = [notes.stringValue dataUsingEncoding:NSUTF8StringEncoding];
            if (data.length > cap) return 255;
            [data getBytes:buf length:data.length];
            *len = data.length;
            summary.stringValue = @"Running…";
            return continuous ? 6 : 2;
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
    for (int i=0; i<wp_count(); i++) {
        if (!roles[i].browser) continue;
        cef_browser_host_t *host = roles[i].browser->get_host(roles[i].browser);
        if (!host) continue;
        host->close_browser(host, 1);
        host->base.release(&host->base);
    }
    for (int i = 0; live && i < 80; i++) @autoreleasepool { cef_do_message_loop_work(); usleep(8000); }
    tabs.delegate = nil;
    [delegate release];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0), ^{
        fprintf(stderr, "CEF shutdown timed out\n");
        _exit(75);
    });
    cef_shutdown();
    for (int i=0; i<wp_count(); i++) [roles[i].pane release];
    [tabs release];
    [names release];
    free(roles);
}
