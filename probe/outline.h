// The host supplies the expected steps. Keep their notes separate from the
// moving checkpoint log so an incoming event cannot replace an active edit.
static NSButton *planToggle;
static NSScrollView *planScroll;
static NSMutableDictionary *planFields, *planTitles;
static NSString *planCurrent;
static BOOL previewing;

static BOOL canRequest, assisted;

static BOOL hasPlanNotes(void) {
    for (NSTextField *field in planFields.allValues)
        if ([field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) return YES;
    return NO;
}

static void planButtons(void) {
    if (!previewing || !canRequest) return;
    BOOL noted = hasPlanNotes();
    advance.title = noted ? @"Request fixes" : @"Start";
    advance.toolTip = noted ? @"Save notes, skip this test and move to the next plan" : nil;
    resume.title = @"Fix now";
    resume.hidden = !assisted || !noted;
    resume.enabled = !resume.hidden;
    resume.toolTip = @"Save notes and wait for the corrected test before moving on";
}

static BOOL savePlanNotes(void) {
    planButtons();
    NSMutableDictionary *values = [NSMutableDictionary dictionary];
    for (NSString *key in planFields) {
        NSTextField *field = planFields[key];
        if (field.stringValue.length) values[key] = field.stringValue;
    }
    NSData *data = [NSJSONSerialization dataWithJSONObject:values options:0 error:nil];
    NSString *path = [NSProcessInfo processInfo].environment[@"WP_PLAN_NOTES"];
    if ([data writeToFile:path atomically:YES]) return YES;
    planToggle.title = @"Could not save outline notes";
    return NO;
}

static void displayPlan(BOOL visible) {
    planScroll.hidden = !visible;
    planToggle.state = visible ? NSControlStateValueOn : NSControlStateValueOff;
    planToggle.title = [NSString stringWithFormat:@"%@ review plan   ·   %lu %@", visible ? @"Hide" : @"Show", (unsigned long)planTitles.count, planTitles.count == 1 ? @"step" : @"steps"];
}

static void showPlan(NSArray *rows, id controller) {
    if (!rows.count) return;
    if (!planScroll) {
        NSRect frame = gallery.frame;
        frame.size.height -= 36;
        gallery.frame = frame;
        planToggle = [NSButton buttonWithTitle:@"Review plan" target:controller action:@selector(togglePlan:)];
        planToggle.frame = NSMakeRect(10, NSMaxY(frame)+2, 260, 32);
        planToggle.autoresizingMask = NSViewMinYMargin;
        [window.contentView addSubview:planToggle];
        planScroll = [[[NSScrollView alloc] initWithFrame:frame] autorelease];
        planScroll.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        planScroll.hasVerticalScroller = YES;
        planScroll.backgroundColor = NSColor.windowBackgroundColor;
        planScroll.documentView = [[[GalleryDocument alloc] initWithFrame:planScroll.contentView.bounds] autorelease];
        [window.contentView addSubview:planScroll];
        planFields = [NSMutableDictionary new];
        planTitles = [NSMutableDictionary new];
        arrange();
    }
    NSView *doc = planScroll.documentView;
    CGFloat y = planTitles.count ? NSHeight(doc.frame) : 6;
    CGFloat width = MAX(630, planScroll.contentSize.width - 56);
    for (NSDictionary *row in rows) {
        NSString *key = row[@"key"];
        if (planTitles[key]) continue;
        NSTextField *heading = [NSTextField labelWithString:[NSString stringWithFormat:@"%lu    %@", (unsigned long)planTitles.count+1,row[@"title"]]];
        heading.font = [NSFont boldSystemFontOfSize:15];
        heading.frame = NSMakeRect(20,y+6,width,22);
        planTitles[key] = heading;
        [doc addSubview:heading];
        y += 32;
        for (NSString *field in @[@"given",@"when",@"then"]) {
            if (![row[field] length]) continue;
            NSTextField *label = [NSTextField wrappingLabelWithString:row[field]];
            label.textColor = [field isEqual:@"then"] ? NSColor.systemTealColor : NSColor.secondaryLabelColor;
            CGFloat h = ceil([label.cell cellSizeForBounds:NSMakeRect(0,0,width,CGFLOAT_MAX)].height)+4;
            label.frame = NSMakeRect(38,y,width,h);
            [doc addSubview:label];
            y += h;
        }
        NSTextField *field = [NSTextField textFieldWithString:@""];
        field.placeholderString = @"Note for this step";
        field.accessibilityLabel = [@"Note for " stringByAppendingString:row[@"title"]];
        field.delegate = controller;
        field.frame = NSMakeRect(38,y+4,width,25);
        [doc addSubview:field];
        planFields[key] = field;
        y += 45;
    }
    [doc setFrameSize:NSMakeSize(width+52,y)];
    planScroll.hasHorizontalScroller = YES;
    displayPlan(YES);
}

static void planEvent(NSDictionary *event, id controller) {
    previewing = event[@"outline"] != nil;
    if (previewing) {
        canRequest = [event[@"canRequest"] boolValue];
        assisted = [event[@"assisted"] boolValue];
        showPlan(event[@"outline"], controller);
        return;
    }
    if (!planScroll) return;
    NSString *key = event[@"id"];
    if (event[@"occurrence"]) key = [NSString stringWithFormat:@"%@@%@",key,event[@"occurrence"]];
    NSTextField *current = planTitles[key];
    if (planCurrent && ![event[@"type"] isEqual:@"failure"]) {
        NSTextField *prior = planTitles[planCurrent];
        prior.textColor = NSColor.systemGreenColor;
        prior.stringValue = [@"✓  " stringByAppendingString:prior.stringValue];
    }
    [planCurrent release];
    planCurrent = current ? [key copy] : nil;
    if (current) {
        current.textColor = NSColor.systemYellowColor;
        if (planScroll.hidden) [current scrollRectToVisible:current.bounds];
    }
}
