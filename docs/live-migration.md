# Moving to one Playwright gallery

Update the CLI and the host’s installed adapter together. If a project pins an old kit, rebuild with `./stage.sh /absolute/new-directory` and reinstall its `adapter.tgz`. A copied skill cannot update the runtime. A launcher that opens the Mac app directly must switch to `node "$WATCHPOINT/cli.cjs" -- command`.

## Existing commands

- Plain review, `--review`, `--continuous` and `--target` now open the same gallery. Existing `--live` flags and the old `--live-only` staging flag remain valid.
- `--watch` observes ordinary Playwright fixtures in the gallery without adding review stops. Use the adapter for failure inspection before teardown. `--headless` runs the ordinary command without a viewer.
- Select one browser per run. Match `--browser` to the Playwright project. Chromium is the default. Firefox, WebKit and installed Chrome are supported. The viewer itself requires Chromium.
- Use `WP_LIVE=1` for interactive reviews and `WP_BROWSER` for the selected target. The CLI still sets `WP_DESKTOP=live` for older integrations. Remove old `WP_VERIFY` and `WP_ZOOM` settings. Display scaling follows the window size.
- Drop the `desktop` and `profile` options and any profile cleanup. Supply a fresh `output` path for evidence. Playwright manages browser contexts.
- Keep the same actions and assertions. Attach existing fixtures with `browser, attach: true, testInfo`, or let Watchpoint create role contexts. Remove code that launches the old app or relies on its role URL fragments.
- Existing gallery approvals retain their identity. An old embedded approval cannot approve a gallery run. Review the migrated variant once. Keep the existing key for the same test across app builds. See [approval rules](live-revisions.md). Keep older evidence directories intact for replay. Live captures use page IDs, so read filenames from `replay.json`.

## Try it

Run from a Playwright host with `WP_ROOT` pointing to the checkout. The second command is an interactive handoff.

```sh
node "$WP_ROOT/cli.cjs" -- node "$WP_ROOT/examples/pair.cjs"
node "$WP_ROOT/cli.cjs" -- node "$WP_ROOT/examples/pair.cjs" --human
node "$WP_ROOT/cli.cjs" --headless -- node "$WP_ROOT/examples/pair.cjs"
```

## Reproduce the checks

From the disposable Playwright host described in [live verification](live-verification.md),
run the following with `WP_ROOT` pointing to the checkout.

```sh
node "$WP_ROOT/checks/live-migration.cjs"
```

The check copies the publish example into a temporary test project. It runs
ordinary Playwright Test and `--continuous`, then checks the fixture's
Published status after each run. It also runs the pair journey headlessly and
simulates a live reviewer typing Second edition and completing the handoff.
The temporary project owns the reports and no user approval is created.
