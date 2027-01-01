# Run and resume reviews

Use the host launcher when available. Otherwise run these commands from the host root. The [example](integration.md) assumes the default Chromium project. For multiple projects, add the same `--project=NAME` to discovery and execution. Include project, roles and fixture in the stable key.

```sh
unset WP_VERIFY WP_PREVIOUS WP_ASSISTED PRIOR_REVIEW
dir=.local-reviews  # keep private and ignored
key=publish.draft.chromium
spec=tests/publish.spec.cjs
statusScript="$WATCHPOINT/skills/watchpoint/scripts/status.cjs"
npx --no-install playwright test "$spec" -g 'publish draft$' --list
node "$statusScript" "$dir" "$key" "$spec"
```

Confirm exactly one test. Save the status before running. One worker alone does not restrict selection.

```sh
node "$WATCHPOINT/cli.cjs" --review "$dir" "$key" "$spec" --live -- npx --no-install playwright test "$spec" -g 'publish draft$' --workers=1 --retries=0
```

Repeat the status command after exit. Replace `--live` with `--headless` for automated verification. Omit `--live` for the embedded desktop. Check actual counts and exit status independently.

## One session, one command per variant

Use the inventory as the queue. Run the status command for each row before and after review. Keep the same working directory, source spelling, key and private directory across attempts. Record evidence paths separately. On resume, reread each status.

- **Failed or interrupted** — Stop and inspect `review.md`, `plan-notes.json` and logs. Keep the failure visible.
- **Deferred** — Check this even for `new`. Map `requested` and `excluded` results to runner skips. Later and Request fixes leave work pending. Collect feedback and continue. Only enable `WP_ASSISTED=1` with a monitored queue that holds `fixNow` until the same case returns. Tell the reviewer when monitoring ends.
- **New or changed** — Queue a tracked desktop review. After corrections verify the exact automated case headlessly, then show it again. Check the current revision even if `ready` is true. Human tasks and deferrals without notes can return directly to desktop.
- **Approved** — Confirm a fresh acceptance by explicit Approve, a clean completed run, no deferral and a changed `approvedAt`. Existing approvals can auto-advance. Product-only edits may leave them valid. For a fresh recorded audit use a new private review directory for the pass and retain it for subsequent checks. Preserve earlier records.

## Inspect without changing approval

Remove `--review DIRECTORY KEY SOURCE`. Use `--live` to step, `--live --continuous` for playback or `--live --target publish draft publish` for the sample checkpoint (scenario, variant, ID). Append an occurrence for repeated IDs. For replay the sample accepts `PRIOR_REVIEW` set to a trusted absolute evidence directory containing `replay.json`. Other hosts supply `previous` to `review()`. Never combine replay with a target.
