# Archived Mac probe

The Watchpoint CLI never launches the old app. To check legacy behavior from a disposable Playwright host after building the probe, run `WP_VERIFY=1 node "$WATCHPOINT/checks/roles.cjs"`. Never set this flag for a real review. To include the binary and notices in a diagnostic kit, use `./stage.sh --with-probe /absolute/new-directory` with the matching SDK. This does not change the launcher.

### Build the macOS desktop

From the Watchpoint checkout, set `export WATCHPOINT="$PWD"`. This build is only for maintaining the old protocol.

Use **trusted, disposable, local test data only**. The desktop runs without the Chromium sandbox and exposes a loopback debugging endpoint. It uses the mock Keychain. Your project must isolate its servers, block external traffic, use synthetic accounts and remove temporary profiles. Keep reports and screenshots private.

The tested build uses Apple's command line developer tools, Blood 0.0.28 on `PATH` and the minimal macosarm64 [CEF SDK](https://cef-builds.spotifycdn.com/) 156.0.35+gee5e2fa. Replace the path below with the extracted folder containing `include` and `Release`.

```sh
export CEF_SDK=/absolute/path/to/sdk
"$WATCHPOINT/probe/build.sh"
```

`WP_VERIFY=1` is reserved for automated smoke tests of the desktop controls. It can enter a note and select a screenshot. `WP_ZOOM=0.48` fits the desktop fixture used for validation.

To check a freshly launched probe independently, run checks/embedded.cjs from a Playwright project with WP_PORT set to its debugging port. The check requires fresh blank panes and tests input, per-pane cookies and local storage on the same origin, reload and resumption. It navigates both panes. Do not use it against a live review.

To check the Cocoa log after downloading the build prerequisites, run from the root with CEF_SDK set.

```sh
(
  set -e
  check=$(mktemp -d)
  trap 'rm -f "$check/activity"; rmdir "$check"' EXIT
  clang -mmacosx-version-min=15.0 -I"$CEF_SDK" -F"$CEF_SDK/Release" -framework 'Chromium Embedded Framework' -framework Cocoa checks/activity.m -o "$check/activity"
  DYLD_FRAMEWORK_PATH="$CEF_SDK/Release" "$check/activity"
)
```

### Local protocol v1

One desktop child hosts one scenario attempt. Role IDs start with a letter and use up to 64 ASCII letters, digits, underscores or hyphens. Display names are distinct single-line labels. Loopback CDP carries browser traffic only. Only the adapter and its child use their private stdin/stdout pipes for control. Host logs stay separate.

Send one UTF-8 JSON line to desktop stdin per checkpoint, at most 65536 bytes including newline. Await the answer before another action. The two lines below show the request and response.

    {"version":1,"type":"checkpoint","run":"r1","scenario":"publish","variant":"draft","attempt":1,"pages":["author","reader"],"sequence":1,"id":"draft","title":"Draft ready","checks":["Reader sees Unpublished"],"next":"Publish"}
    {"version":1,"type":"next","run":"r1","sequence":1,"note":"","selected":[1]}

Use a fresh run UUID, positive attempt, unique checkpoint IDs and contiguous sequences starting at one. Progress uses the same sequence and identity with type `progress`, title, empty checks and empty next. Await `{"version":1,"type":"ack","run":"r1","sequence":1}` before sending another event. Unknown versions and commands fail closed. Ignore duplicate or stale replies by run and sequence. The selected indices request screenshots before resuming. A full preflight checkpoint uses `watchpoint.plan` with `outline` and `canRequest`. It accepts `next`, `request` and, when assisted, `fixNow`. An `approval` event accepts `approve` or `later`. EOF from the adapter ends the desktop session. A disconnect while waiting fails the review. Process status conveys completion or failure.
