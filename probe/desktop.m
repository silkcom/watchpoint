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
    NSView *tile, *pane;
    NSTextField *name;
    NSButton *capture, *focus;
    int identifier;
} Role;
static Role *roles;
static NSArray<NSString *> *names;
static NSScrollView *gallery;
static int focused = -1;
int wp_count(void) { return (int)names.count; }
static int live, panelHeight;
static NSTextField *notes;
static NSTextView *summary;
static NSString *nextAction;
static NSButton *advance, *resume, *endRun;
static uint8_t exitChoice;
static bool continuous, pauseRequested, approving;
static bool submitted, ending, handoff, draft;

bool wp_selected(int slot) { return roles[slot].capture.state == NSControlStateValueOn; }

@interface GalleryDocument : NSView
@end
@implementation GalleryDocument
- (BOOL)isFlipped { return YES; }
@end

// Keep every CEF view attached. Moving between parents can end a browser session.
static void arrange(void) {
    const CGFloat gap = 8;
    int n = wp_count();
    CGFloat height = NSHeight(gallery.bounds);
    CGFloat width = NSWidth(gallery.bounds);
    int columns = focused >= 0 ? 1 : MIN(n, ceil(sqrt(n * width / (1.65 * height))));
    columns = MIN(columns, MAX(1, floor((width - 24) / 320)));
    int count = focused < 0 ? n : n-1;
    int rows = (count+columns-1) / columns;
    CGFloat h = MAX(210, floor((height-gap)/rows) - gap);
    CGFloat total = MAX(height, gap + rows * (h+gap));
    gallery.hasVerticalScroller = total > height;
    width = gallery.contentSize.width;
    [gallery.documentView setFrameSize:NSMakeSize(width, total)];
    CGFloat w = focused < 0 ? floor((width-gap)/columns) - gap : MAX(310, floor(width * 0.30));
    int index = 0;
    for (int i=0; i<n; i++) {
        Role *r = &roles[i];
        if (i == focused) {
            r->tile.frame = NSMakeRect(gap, gallery.contentView.bounds.origin.y + gap,
                                       width-w-3*gap, height-2*gap);
        } else {
            int row = index / columns;
            int inRow = MIN(columns, count - row*columns);
            CGFloat x = focused >= 0 ? width-w-gap :
                floor((width - inRow*(w+gap) + gap)/2) + (index%columns)*(w+gap);
            r->tile.frame = NSMakeRect(x, gap+row*(h+gap), w, h);
            index++;
        }
        CGFloat tw = NSWidth(r->tile.bounds), th = NSHeight(r->tile.bounds);
        r->name.frame = NSMakeRect(12, th-27, tw-202, 19);
        r->capture.frame = NSMakeRect(tw-186, th-28, 103, 22);
        r->focus.frame = NSMakeRect(tw-84, th-32, 80, 30);
        r->focus.title = i == focused ? @"Gallery" : @"Focus";
        r->focus.accessibilityLabel = i == focused ? @"Return to gallery" :
            [@"Focus " stringByAppendingString:names[i]];
        r->tile.layer.borderColor = (i == focused ? NSColor.systemTealColor :
                                     NSColor.separatorColor).CGColor;
        r->tile.layer.borderWidth = i == focused ? 2 : 1;
        r->pane.frame = NSMakeRect(2, 2, tw-4, th-38);
    }
}
#include "outline.h"
@interface CloseDelegate : NSObject <NSWindowDelegate, NSTextFieldDelegate, NSApplicationDelegate>
@end
@implementation CloseDelegate
- (BOOL)applicationShouldHandleReopen:(NSApplication *)app hasVisibleWindows:(BOOL)visible {
    if (window.miniaturized) [window deminiaturize:nil];
    [window makeKeyAndOrderFront:nil];
    return NO;
}
- (void)controlTextDidChange:(NSNotification *)notification {
    if (notification.object != notes) { savePlanNotes(); return; }
    draft = advance.enabled;
}
- (void)togglePlan:(id)sender {
    displayPlan(planScroll.hidden);
}
- (void)windowDidResize:(NSNotification *)notification { arrange(); }
- (void)scrolled:(NSNotification *)notification {
    if (focused < 0) return;
    [roles[focused].tile setFrameOrigin:NSMakePoint(8, gallery.contentView.bounds.origin.y + 8)];
}
- (void)focus:(NSButton *)button {
    focused = button.tag == focused ? -1 : (int)button.tag;
    arrange();
    [gallery.documentView scrollPoint:NSZeroPoint];
    if (focused < 0) [gallery.documentView scrollRectToVisible:roles[button.tag].tile.frame];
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
    if (previewing) {
        if (!savePlanNotes()) return;
        if (canRequest && hasPlanNotes()) exitChoice = sender == resume ? 14 : 13;
        displayPlan(NO);
        continuous = false;
    } else if (approving) {
        exitChoice = sender == advance ? 11 : 12;
        continuous = false;
    } else if (!endRun.hidden) {
        if (sender == endRun) exitChoice = 10;
        if (sender == resume) exitChoice = 9;
        endRun.hidden = YES;
        continuous = false;
    } else if (!handoff) continuous = sender == resume;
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

static CloseDelegate *delegate;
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
        role->capture.enabled = role->focus.enabled = NO;
        role->name.stringValue = [names[i] stringByAppendingString:@" (closed)"];
        NSTextField *message = [NSTextField labelWithString:@"Browser closed"];
        message.frame = NSMakeRect(16, 16, 240, 24);
        [role->pane addSubview:message];
        if (i == focused) [delegate focus:role->focus];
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
    names = [([env[@"WP_ROLES"] componentsSeparatedByString:@"\n"] ?: @[@"Browser"]) retain];
    roles = calloc(names.count, sizeof(Role));
    if (!roles) return false;
    delegate = [CloseDelegate new];
    gallery = [[NSScrollView alloc] initWithFrame:NSMakeRect(0, panelHeight, 1100, 680-panelHeight)];
    gallery.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    gallery.backgroundColor = [NSColor colorWithWhite:0.08 alpha:1];
    gallery.documentView = [[[GalleryDocument alloc] initWithFrame:gallery.bounds] autorelease];
    [window.contentView addSubview:gallery];
    gallery.contentView.postsBoundsChangedNotifications = YES;
    [NSNotificationCenter.defaultCenter addObserver:delegate selector:@selector(scrolled:)
        name:NSViewBoundsDidChangeNotification object:gallery.contentView];
    for (int i=0; i<wp_count(); i++) {
        Role *r = &roles[i];
        r->tile = [[[NSView alloc] init] autorelease];
        r->tile.wantsLayer = YES;
        r->tile.layer.backgroundColor = [NSColor colorWithWhite:0.18 alpha:1].CGColor;
        r->tile.layer.cornerRadius = 9;
        r->tile.layer.masksToBounds = YES;
        [gallery.documentView addSubview:r->tile];
        r->name = [NSTextField labelWithString:names[i]];
        r->name.font = [NSFont systemFontOfSize:13 weight:NSFontWeightSemibold];
        r->name.lineBreakMode = NSLineBreakByTruncatingTail;
        r->name.toolTip = names[i];
        r->capture = [NSButton checkboxWithTitle:@"Screenshot" target:nil action:NULL];
        r->capture.accessibilityLabel = [@"Screenshot " stringByAppendingString:names[i]];
        r->capture.enabled = NO;
        r->capture.hidden = !panelHeight;
        r->focus = [NSButton buttonWithTitle:@"Focus" target:delegate action:@selector(focus:)];
        r->focus.tag = i;
        r->focus.hidden = wp_count() == 1;
        r->pane = [[[NSView alloc] init] autorelease];
        [r->tile addSubview:r->name];
        [r->tile addSubview:r->capture];
        [r->tile addSubview:r->focus];
        [r->tile addSubview:r->pane];
    }
    arrange();
    [window center];
    return true;
} }
bool wp_embed(int side) { @autoreleasepool {
    NSView *pane = roles[side].pane;
    cef_window_info_t info = {.size = sizeof(info), .parent_view = pane, .bounds = {0,0,pane.bounds.size.width,pane.bounds.size.height}, .runtime_style = CEF_RUNTIME_STYLE_ALLOY};
    cef_request_context_settings_t config = {.size = sizeof(config)};
    cef_request_context_t *context = cef_request_context_create_context(&config, NULL);
    if (!context) return false;
    cef_browser_settings_t settings = {.size = sizeof(settings)};
    cef_string_t url = {};
    const char *start = [NSString stringWithFormat:@"about:blank#role%d", side].UTF8String;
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
static void add(NSView *view, int x, int y, int w, int h, NSUInteger mask) {
    view.frame = NSMakeRect(x, y, w, h);
    view.autoresizingMask = mask;
    [window.contentView addSubview:view];
}

static void start(void) {
    window.delegate = delegate;
    if (panelHeight) {
        NSScrollView *scroll = [NSTextView scrollableTextView];
        summary = scroll.documentView;
        summary.editable = NO;
        summary.font = [NSFont systemFontOfSize:13];
        summary.textColor = NSColor.labelColor;
        summary.string = @"Opening review…";
        notes = [NSTextField textFieldWithString:@""];
        notes.placeholderString = @"Optional note · Selected screenshots may include sensitive information";
        notes.delegate = delegate;
        notes.enabled = NO;
        advance = [NSButton buttonWithTitle:@"Next" target:delegate action:@selector(advance:)];
        resume = [NSButton buttonWithTitle:@"Continue" target:delegate action:@selector(advance:)];
        resume.enabled = NO;
        advance.enabled = NO;
        add(scroll, 18, 52, 1064, 122, NSViewWidthSizable);
        endRun = [NSButton buttonWithTitle:@"End run" target:delegate action:@selector(advance:)];
        endRun.hidden = YES;
        add(endRun, 750, 10, 106, 36, NSViewMinXMargin);
        add(notes, 18, 16, 720, 24, NSViewWidthSizable);
        add(resume, 856, 10, 104, 36, NSViewMinXMargin);
        add(advance, 962, 10, 126, 36, NSViewMinXMargin);
        const char *file = getenv("WP_OUTLINE");
        if (file) {
            NSData *data = [NSData dataWithContentsOfFile:[NSString stringWithUTF8String:file]];
            if (data) showPlan([NSJSONSerialization JSONObjectWithData:data options:0 error:nil], delegate);
        }
        fcntl(STDIN_FILENO, F_SETFL, O_NONBLOCK);
    }
    // The CLI starts the executable directly. Give it a normal Dock tile
    // without activating it over the user's current application.
    [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    NSApp.delegate = delegate;
    [NSApp finishLaunching];
    NSApp.applicationIconImage = [NSImage imageWithSize:NSMakeSize(128, 128)
        flipped:NO drawingHandler:^BOOL(NSRect bounds) {
            [[NSColor colorWithSRGBRed:0.07 green:0.11 blue:0.19 alpha:1] setFill];
            [[NSBezierPath bezierPathWithRoundedRect:NSInsetRect(bounds, 7, 7)
                                             xRadius:26 yRadius:26] fill];
            [[NSColor colorWithSRGBRed:0.2 green:0.92 blue:0.83 alpha:1] setStroke];
            NSBezierPath *ring = [NSBezierPath bezierPathWithOvalInRect:NSInsetRect(bounds, 23, 23)];
            ring.lineWidth = 8;
            [ring stroke];
            [NSColor.whiteColor setFill];
            NSBezierPath *play = [NSBezierPath bezierPath];
            [play moveToPoint:NSMakePoint(52, 41)];
            [play lineToPoint:NSMakePoint(90, 64)];
            [play lineToPoint:NSMakePoint(52, 87)];
            [play closePath];
            [play fill];
            return YES;
        }];
    [window orderFront:nil];
}

// Progress is transient. Only authored messages reach the panel, never
// page contents, typed values or Playwright selectors.
static void appendActivity(NSString *text, BOOL checkpoint) {
    if (!text.length) return;
    NSTextStorage *log = summary.textStorage;
    NSString *prefix = log.length ? (checkpoint ? @"\n\n" : @"\n") : @"";
    NSString *line = [prefix stringByAppendingString:checkpoint ? text : [@"•  " stringByAppendingString:text]];
    NSDictionary *style = @{
        NSFontAttributeName: [NSFont systemFontOfSize:13],
        NSForegroundColorAttributeName: checkpoint ? NSColor.labelColor : NSColor.secondaryLabelColor
    };
    [log beginEditing];
    NSUInteger start = log.length + prefix.length;
    [log appendAttributedString:[[[NSAttributedString alloc] initWithString:line attributes:style] autorelease]];
    if (checkpoint) {
        NSRange heading = [text lineRangeForRange:NSMakeRange(0, 0)];
        [log addAttribute:NSFontAttributeName value:[NSFont boldSystemFontOfSize:13]
                    range:NSMakeRange(start, heading.length)];
    }
    // Bound continuous playback while keeping the newest event intact.
    if (log.length > 131072 && start) {
        NSUInteger trim = MIN(start, log.length - 65536);
        NSRange old = [log.string lineRangeForRange:NSMakeRange(0, trim)];
        [log deleteCharactersInRange:NSMakeRange(0, MIN(start, NSMaxRange(old)))];
    }
    [log endEditing];
    [summary scrollRangeToVisible:NSMakeRange(log.length, 0)];
}

static void beginInterval(void) {
    summary.string = @"";
    appendActivity(nextAction, NO);
    [nextAction release];
    nextAction = nil;
}

void wp_progress(const uint8_t *text, size_t len) { @autoreleasepool {
    appendActivity([[[NSString alloc] initWithBytes:text length:len encoding:NSUTF8StringEncoding] autorelease], NO);
} }
static void checkpoint(const uint8_t *text, size_t len) {
    appendActivity([[[NSString alloc] initWithBytes:text length:len encoding:NSUTF8StringEncoding] autorelease], YES);
}
bool wp_running(const uint8_t *text, size_t len) { @autoreleasepool {
    if (pauseRequested) return false;
    continuous = true;
    resume.title = @"Pause at next";
    resume.enabled = YES;
    checkpoint(text, len);
    return true;
} }
static NSPanel *comparison;
static NSButton *broken;
bool wp_broken(void) { return broken.state == NSControlStateValueOn; }

// Read only private PNGs inside the prior report directory, even after a rename.
static NSImage *priorImage(NSString *name) {
    if (![name isKindOfClass:NSString.class] || ![name.lastPathComponent isEqual:name] ||
        ![name hasSuffix:@".png"] || !getenv("WP_PRIOR")) return nil;
    int dir = open(getenv("WP_PRIOR"), O_RDONLY | O_DIRECTORY | O_NOFOLLOW_ANY);
    if (dir < 0) return nil;
    int fd = openat(dir, name.fileSystemRepresentation, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    close(dir);
    if (fd < 0) return nil;
    NSFileHandle *file = [[[NSFileHandle alloc] initWithFileDescriptor:fd closeOnDealloc:YES] autorelease];
    struct stat st;
    if (fstat(fd, &st) || !S_ISREG(st.st_mode) || st.st_nlink != 1 ||
        st.st_uid != getuid() || (st.st_mode & 077) || st.st_size > 32*1024*1024) return nil;
    NSData *data = [file readDataToEndOfFileAndReturnError:NULL];
    if (data.length < 8 || memcmp(data.bytes, "\x89PNG\r\n\x1a\n", 8)) return nil;
    return [[[NSImage alloc] initWithData:data] autorelease];
}

void wp_previous(const uint8_t *line, size_t len) { @autoreleasepool {
    broken = nil;
    [comparison release];
    comparison = nil;
    NSDictionary *event = [NSJSONSerialization JSONObjectWithData:[NSData dataWithBytes:line length:len] options:0 error:NULL];
    planEvent(event, delegate);
    [nextAction release];
    nextAction = [event[@"next"] copy];
    if (!getenv("WP_PRIOR")) return;
    NSDictionary *previous = event[@"previous"];
    if (![previous isKindOfClass:NSDictionary.class]) return;
    comparison = [[NSPanel alloc] initWithContentRect:NSMakeRect(0,0,470,440)
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:NO];
    comparison.title = @"Previous finding";
    comparison.floatingPanel = YES;
    comparison.minSize = NSMakeSize(260,180);
    [comparison setFrameTopLeftPoint:NSMakePoint(NSMaxX(window.frame)-470, NSMaxY(window.frame))];
    broken = [NSButton checkboxWithTitle:@"Still broken" target:nil action:NULL];
    broken.frame = NSMakeRect(12,8,180,24);
    [comparison.contentView addSubview:broken];
    NSScrollView *scroll = [NSTextView scrollableTextView];
    scroll.frame = NSMakeRect(0,40,470,400);
    scroll.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [comparison.contentView addSubview:scroll];
    NSTextView *text = scroll.documentView;
    text.editable = NO;
    text.textContainerInset = NSMakeSize(10,10);
    NSMutableString *body = [NSMutableString stringWithFormat:@"Previous note\n%@\n", previous[@"note"]];
    if (previous[@"fix"]) [body appendFormat:@"\nSupplied fix\n%@\n",previous[@"fix"]];
    text.string = body;
    for (NSString *name in previous[@"screenshots"]) {
        NSImage *image = priorImage(name);
        NSString *label = [NSString stringWithFormat:@"\n%@%@\n",name,image ? @"" : @" (unavailable)"];
        [text.textStorage appendAttributedString:[[[NSAttributedString alloc] initWithString:label] autorelease]];
        if (!image || image.size.width <= 0) continue;
        NSTextAttachment *attachment = [[[NSTextAttachment alloc] init] autorelease];
        attachment.image = image;
        attachment.bounds = NSMakeRect(0,0,415,415*image.size.height/image.size.width);
        [text.textStorage appendAttributedString:[NSAttributedString attributedStringWithAttachment:attachment]];
    }
    text.textColor = NSColor.labelColor;
    [comparison orderFront:nil];
} }

// Resizing may autorelease CEF views. Drain before the next page close.
void wp_show(const uint8_t *text, size_t len, bool human, bool failure, bool terminal, bool approval) { @autoreleasepool {
    approving = approval;
    handoff = human;
    exitChoice = 0;
    endRun.hidden = !failure;
    advance.hidden = terminal;
    advance.title = previewing ? @"Start" : approval ? @"Approve" : human ? @"Finished" : @"Next";
    checkpoint(text, len);
    notes.enabled = !previewing;
    notes.stringValue = @"";
    for (int i=0; i<wp_count(); i++) {
        roles[i].capture.state = NSControlStateValueOff;
        roles[i].capture.enabled = roles[i].browser != NULL;
    }
    pauseRequested = false;
    resume.title = approval ? @"Later" : failure ? @"Skip test" : @"Continue";
    resume.enabled = !human && !previewing;
    resume.hidden = NO;
    advance.toolTip = resume.toolTip = nil;
    planButtons();
    advance.enabled = YES;
    if (human || failure || !getenv("WP_VERIFY")) return;
    static int stop;
    if (!stop++) {
        [window setContentSize:NSMakeSize(1050, 660)];
        for (int i = 0; i < 2; i++) {
            NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeMouseMoved
                location:NSMakePoint(260+i*525, 400) modifierFlags:0 timestamp:NSProcessInfo.processInfo.systemUptime
                windowNumber:window.windowNumber context:nil eventNumber:0 clickCount:0 pressure:0];
            [NSApp sendEvent:event];
        }
        notes.stringValue = @"Inspect selection";
        int slot = MIN(2, wp_count()-1);
        Role *role = &roles[slot];
        if (role->browser) {
            NSRect original = role->pane.frame;
            if (wp_count() > 1) {
                [role->focus performClick:nil];
                if (focused != slot || NSWidth(role->pane.frame) <= NSWidth(original)) abort();
            }
            [role->capture performClick:nil];
            if (wp_count() > 1) [role->focus performClick:nil];
            if (focused != -1 || !NSEqualRects(role->pane.frame, original) || !wp_selected(slot)) abort();
        }
    }
    [advance performSelector:@selector(performClick:) withObject:nil afterDelay:0.5];
} }

// 0 end, 1 checkpoint, 2 Next, 6 Continue, 7 draft, 255 invalid input.
uint8_t wp_poll(uint8_t *buf, size_t cap, uint64_t *len) {
    if (!window.delegate) @autoreleasepool { start(); }
    *len = 0;
    while (!ending && (panelHeight || live)) @autoreleasepool {
        cef_do_message_loop_work();
        if (submitted || draft) {
            draft = false;
            NSData *data = [notes.stringValue dataUsingEncoding:NSUTF8StringEncoding];
            if (data.length > cap) return 255;
            [data getBytes:buf length:data.length];
            *len = data.length;
            if (!submitted) return 7;
            [comparison orderOut:nil];
            submitted = false;
            notes.enabled = NO;
            beginInterval();
            for (int i=0; i<wp_count(); i++) roles[i].capture.enabled = NO;
            if (exitChoice) return exitChoice;
            return handoff ? 8 : continuous ? 6 : 2;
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
    return ending && panelHeight ? 255 : 0;
}

bool wp_reply(const uint8_t *text, size_t len) {
    return fwrite(text, 1, len, stdout) == len && putchar('\n') != EOF && fflush(stdout) == 0;
}

void wp_close(void) {
    [comparison orderOut:nil];
    [comparison release];
    NSApp.delegate = nil;
    window.delegate = nil;
    for (int i=0; i<wp_count(); i++) {
        if (!roles[i].browser) continue;
        cef_browser_host_t *host = roles[i].browser->get_host(roles[i].browser);
        if (!host) continue;
        host->close_browser(host, 1);
        host->base.release(&host->base);
    }
    for (int i = 0; live && i < 80; i++) @autoreleasepool { cef_do_message_loop_work(); usleep(8000); }
    [NSNotificationCenter.defaultCenter removeObserver:delegate];
    [delegate release];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0), ^{
        fprintf(stderr, "CEF shutdown timed out\n");
        _exit(75);
    });
    cef_shutdown();
    [gallery release];
    [names release];
    free(roles);
}
