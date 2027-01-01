# Live Playwright verification

The original twelve Chromium checks passed on macOS with Node 26.12.0, Playwright Test
1.66.1 and Chromium 161.0.8219.4. These results cover disposable fixtures.
They do not establish compatibility with other versions or applications.

## Browser selection

The browser check passed with Playwright 1.66.1 on macOS using Chromium
161.0.8219.4, Firefox 162.0.1, WebKit 27.2 and installed Google Chrome
159.0.8154.113. Each ran separately with the same Chromium viewer. The check
covers fresh frames, keyboard and pointer input, a native touch tap, popup
capture and closure, approvals with separate keys, attachment to a real worker
and passive observation. It also checks that a mismatched fixture is rejected.

From the host project, install the Playwright engines and run the check.
Omit the last command on machines without Google Chrome.

```sh
npx --no-install playwright install chromium firefox webkit
node "$WP_ROOT/checks/live-browsers.cjs"
node "$WP_ROOT/checks/live-browsers.cjs" chrome
```

## Reproduce

Use a trusted, disposable Playwright project with matching `playwright` and
`@playwright/test` packages, headed Chromium and its headless shell installed.
Run from that project's directory in a desktop session. Set `WP_ROOT` to this
Watchpoint checkout. The checks use local servers and generated test data.
The watch check opens a window. Leave it open until the check exits.

```sh
for check in parity attach watch observe controls tabs gallery surface mobile review evidence revisions
do
  node "$WP_ROOT/checks/live-$check.cjs" || exit 1
done
```

The evidence check deliberately closes a selected page. The expected capture
warning mentions p2. Each check signals failure with a nonzero exit status.

## What passed

[The shared journey](../examples/sessions.cjs) ran three times in
[the parity check](../checks/live-parity.cjs). Plain Playwright ran first,
followed by simulated review in a real Chromium viewer and an unchanged
tracked rerun. All three executed the same browser assertions.

- Two Alex sessions remained independent. The desktop popup shared its
  opener's login and storage. Both popup and context events identified the
  same page. Jo's phone responded to a swipe and went offline independently.
- Jo's script stopped at a debugger statement while the desktop completed
  a request. The paused call frame still showed the waiting state. The script
  continued after resume and the phone retained the selected trip.
- The reviewer saw four panes, selected the desktop popup and recorded a
  note. After closure three panes remained. The report covered all three
  checkpoints and the replay associated the note with one 1440-pixel-wide
  popup capture. The simulated approval lived only in the temporary fixture.
  The next run recorded three automatic decisions and no captures.

| Additional checks | Observed behavior |
| --- | --- |
| attach, watch, observe | Existing fixture ownership, context discovery, ordinary worker observation, Firefox rejection and command exit status |
| controls | Direct and connected browser assertions for storage state, permission isolation, HTTP routes, request failures, offline state, WebSocket interception, clocks and CDP |
| tabs, gallery | Participant naming, popup and programmatic pages, focus, resizing, closure, crash handling and isolation |
| surface, mobile | Fresh frames, scaled pointer input, typing, shortcuts, scrolling, touch taps and swipes, device geometry and peer interaction during a JavaScript pause |
| review, evidence | Handoffs, pause, interruption, failure inspection, draft updates, replay, selective capture and warnings for closed pages |
| revisions | Browser settings preserve approval, changed expectations trigger [review](live-revisions.md) and credential values stay out of receipts |

## Limits

- The native Chromium lifecycle freeze command left timers running in the
  tested visible pages. The checks verify JavaScript pause and resume via
  CDP. Full lifecycle suspension, network suspension and background discard
  remain unverified.
- Declare both viewport and screen when asserting orientation. On Playwright
  1.66.1 the iPhone 13 landscape preset kept a 750 × 342 CSS viewport and
  390 × 844 screen with `portrait-primary`. An explicit 844 × 390 screen
  produced `landscape-primary`. Both persisted after viewer resize and tap.
- Mobile coverage uses Chromium emulation and single-touch gestures. Physical
  phones and multitouch remain unverified. Firefox and WebKit support viewer
  taps only for touch input. A drag on a touch page is ignored in these engines.
- Passive `--watch` uses the selected local browser with Playwright
  Test's connected browser fixture. Project launch options do not carry over.
  A fast-closing page can disappear before its first frame. The runner owns
  teardown. Use in-process review for failure inspection before teardown.
- This suite exercises the live adapter. It does not compare every legacy
  desktop feature or authorize migration of an existing project's approvals.
