# Watchpoint

Local macOS feasibility prototype. A Blood program hosts two embedded Chromium panes through a native Cocoa and CEF bridge. An external Playwright process drives the same live pages as the reviewer.

## Build the experiment

Tested on Apple silicon with Blood 0.0.28, command line developer tools and the minimal macosarm64 [CEF build](https://cef-builds.spotifycdn.com/) 156.0.35+gee5e2fa. Supply the extracted SDK folder containing include and Release and put Blood on PATH. Build from the repository root.

    CEF_SDK=/absolute/path/to/sdk ./probe/build.sh
    (cd probe && blood check && blood test --engine vm)

Use **trusted, disposable, local test data only**. This development build uses an ad hoc helper, no Chromium sandbox and a loopback debugging endpoint. The native host requires a new empty, owner-only profile directory. Both the main process and helper binaries use the Chromium mock Keychain to avoid accessing personal credentials. The host project owns test authentication, external request blocking, server isolation and removal of the temporary profile after exit.

## First milestone

The CommonJS review helper accepts a Playwright chromium driver, an unused private output path and an unused profile path. Its callback receives the author and reader pages and a stop function. The host must await each stop with a stable unique id, title, checks and next action. A stop sends one JSON line to Blood and waits for the reviewer. Next captures only the checked panes before returning and appends a Markdown entry. A normal run needs no automation flags. WP_VERIFY=1 is reserved for the smoke test that exercises the controls automatically, including resizing, a note and a reader screenshot. WP_ZOOM=0.48 fits the desktop fixture used for validation.

To check a freshly launched probe independently, run checks/embedded.cjs from a Playwright project with WP_PORT set to its debugging port. The check requires two blank labeled panes and tests input, per-pane cookies and local storage on the same origin, reload and resumption. It navigates both panes. Do not use it against a live review.

This prototype has no release artifacts or supported external API yet.
