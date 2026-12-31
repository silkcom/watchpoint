// Exercise the real Cocoa log without launching the browsers.
#import "../probe/desktop.m"
#include <assert.h>

int main(void) { @autoreleasepool {
    [NSApplication sharedApplication];
    NSScrollView *scroll = [NSTextView scrollableTextView];
    scroll.frame = NSMakeRect(0, 0, 420, 100);
    summary = scroll.documentView;
    wp_progress((const uint8_t *)"Open", 4);
    wp_progress((const uint8_t *)"Save", 4);
    checkpoint((const uint8_t *)"Draft saved\nReady", 17);
    assert([summary.string isEqual:@"•  Open\n•  Save\n\nDraft saved\nReady"]);
    const char *event = "{\"next\":\"Publish draft\"}";
    wp_previous((const uint8_t *)event, strlen(event));
    beginInterval();
    assert([summary.string isEqual:@"•  Publish draft"]);
    for (int i=0; i<20; i++) appendActivity(@"Check article title", NO);
    checkpoint((const uint8_t *)"Published", 9);
    assert([summary.string hasSuffix:@"\n\nPublished"]);
    assert(scroll.contentView.bounds.origin.y > 0);
    beginInterval();
    assert(summary.string.length == 0);
    puts("Activity order, scrolling and reset passed");
    return 0;
} }
