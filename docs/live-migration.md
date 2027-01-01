# Choosing a Watchpoint review path

Use **one browser engine per run**. Choose Chromium, Firefox, WebKit or installed Google Chrome with `--browser`.
All participants in that run share the engine and can use different device
settings, permissions, storage and network conditions. Mixing engines within one gallery
is outside the design.

## What moved

Choose a matching Playwright project for the selected browser. The publish example uses Playwright Test's own browser and page for
`--live`. It attaches the viewer, labels the existing context `author`, and
leaves fixture teardown to the runner. Ordinary Playwright execution and
embedded review call the same publish function. The embedded host creates its
own page. Review the nonsecret `publish-fixture-v1` revision when copying the
example and [change it](live-revisions.md) when the fixture changes.

The author and reader example uses two managed contexts in live mode. The
author can edit the draft in the viewer during a handoff. Selecting Finished
waits for queued input on open pages before the journey checks the edited text.

## Reproduce the checks

From the disposable Playwright host described in [live verification](live-verification.md),
run the following with `WP_ROOT` pointing to the checkout.

```sh
node "$WP_ROOT/checks/live-migration.cjs"
```

The check copies the publish example into a temporary test project. It runs
ordinary Playwright Test and `--live --continuous`, then checks the fixture's
Published status after each run. It also runs the pair journey headlessly and
simulates a live reviewer typing Second edition and completing the handoff.
The temporary project owns the reports and no user approval is created.

## Why embedded review stays available

The existing desktop command remains the default on an installed CEF host.
Add `--live` before the command separator to opt into a live viewer.
For the pair example in a checkout, these commands select embedded review,
live review with a manual edit, and automated execution respectively.

```sh
node "$WP_ROOT/cli.cjs" -- node "$WP_ROOT/examples/pair.cjs"
node "$WP_ROOT/cli.cjs" --live -- node "$WP_ROOT/examples/pair.cjs" --human
node "$WP_ROOT/cli.cjs" --headless -- node "$WP_ROOT/examples/pair.cjs"
```

Keep the embedded route until projects have verified the live path against
their native desktop workflows, including keyboard shortcuts, interruption
and recovery, and validated Playwright upgrades. The migration check did
not run the native CEF app. Chromium's lifecycle freeze command also left
timers running during verification. Debugger pause covers page scripts only.
Passive observation cannot keep a failed worker's pages alive after teardown.
Use in-process review when inspection must precede teardown. Keep approvals
separate across hosts and review a migrated scenario before trusting playback.
