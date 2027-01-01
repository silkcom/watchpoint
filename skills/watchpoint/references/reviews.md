# Run and resume reviews

Use the host launcher when available. Otherwise run these commands from the host root. The [example](integration.md) assumes the default Chromium project. For multiple projects, add the same `--project=NAME` to discovery and execution. Match `browser` to the project. Use a stable key per test variant. Keep existing keys across app builds.

```sh
unset WP_PREVIOUS WP_ASSISTED PRIOR_REVIEW
dir=.local-reviews  # keep private and ignored
browser=chromium
key="publish.draft.$browser"
spec=tests/publish.spec.cjs
statusScript="$WATCHPOINT/skills/watchpoint/scripts/status.cjs"
npx --no-install playwright test "$spec" -g 'publish draft$' --list
node "$statusScript" "$dir" "$key" "$spec"
```

Confirm exactly one test. Save the status before running. One worker alone does not restrict selection.

```sh
node "$WATCHPOINT/cli.cjs" --review "$dir" "$key" "$spec" --live --browser "$browser" -- npx --no-install playwright test "$spec" -g 'publish draft$' --workers=1 --retries=0
```

Repeat the status command after exit. Replace `--live --browser "$browser"` with `--headless` for automated verification. Existing Mac app approvals require a fresh gallery review. Check actual counts and exit status independently.

## One session, one command per variant

Use the inventory as the queue. Run the status command for each row before and after review. Keep the same working directory, source spelling, key and private directory across attempts. Record evidence paths separately. On resume, reread each status. After test changes, run tracked review to compare the actual plan and checkpoints. Headless runs record exit status only.

- **Plan feedback** — Read the single note for the whole plan (`watchpoint.plan` in replay). Keep checkpoint feedback separate.
- **Failed or interrupted** — Stop and inspect `review.md`, `plan-notes.json` and logs. A failed test requires fresh approval even after a passing rerun. A canceled viewer alone preserves approval.
- **Deferred** — Check this even for `new`. Map `requested` and `excluded` results to runner skips. Later and Request fixes leave work pending. Collect feedback and continue. Only enable `WP_ASSISTED=1` with a monitored queue that holds `fixNow` until the same case returns. Tell the reviewer when monitoring ends.
- **New or changed** — Queue a tracked live review. After corrections verify the exact automated case headlessly, then show it again. Check the current revision even if `ready` is true. Human tasks and deferrals without notes can return directly to review.
- **Approved** — Confirm a fresh acceptance by explicit Approve, a clean completed run, no deferral and a changed `approvedAt`. Existing approvals can auto-advance. Keep approvals across app changes, helper refactors and browser configuration changes. For a fresh recorded audit use a new private review directory for the pass and retain it for subsequent checks. Preserve earlier records.

## Inspect without changing approval

Remove `--review DIRECTORY KEY SOURCE`. Keep `--live --browser "$browser"` and the same host selector. Add `--continuous` for playback or `--target publish draft publish` for the sample checkpoint (scenario, variant, ID). Append an occurrence for repeated IDs.

The reviewer can open **Plan & activity** without discarding draft feedback. Notes and selected tab captures belong on the affected checkpoint before Next. A closed selection produces a warning. For replay, set `PRIOR_REVIEW` on the sample command to a trusted canonical evidence directory containing `replay.json`. Other hosts pass `previous` to `review()`. Use fresh output paths. Never combine replay with a target.
