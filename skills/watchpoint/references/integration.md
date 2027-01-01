# Connect a test

The CLI cannot add checkpoints to plain tests. Use the host's conventions or adapt [the behavior](../examples/publish.behavior.md) and [the spec](../examples/publish.spec.cjs). This standalone example uses an in-memory page. To try it in a disposable CommonJS Playwright project with the adapter and Chromium installed:

```sh
mkdir -p tests
cp -n "$WATCHPOINT"/skills/watchpoint/examples/publish.* tests/
node "$WATCHPOINT/cli.cjs" --headless -- npx --no-install playwright test tests/publish.spec.cjs --workers=1
```

## Adapt an existing test

1. Keep one behavior file per workflow. Give each step a stable ID and pin its reviewed wording separately. The sample pins the SHA-256 of one trimmed block with LF line endings. For multiple steps check IDs, order and revisions before setup. On drift, report file, line and ID. Review the changed behavior and corresponding assertions before updating the pin. Never auto-accept current text.
2. Share one journey for actions and assertions. Run it directly without `WP_DESKTOP`. With `WP_LIVE=1`, keep failures inside the `review()` callback for inspection. Treat `WP_DESKTOP` as a marker, never a path.
3. Pass the full ordered `outline` and helper paths in `sources`. Await `stop.plan?.(rows)` before each group. Read activity text from the file. Record only safe details. Stop after visible changes. Label an outcome verified only after its assertion passes. Put visual questions in `lookFor`.
4. For human tasks declare `humanRequired: true`, await `stop.handoff(...)`, then assert the result. Check exclusions before setup even when bypassing the adapter. Skip explicitly under `WP_AUTOMATED_ONLY=1`. Otherwise reject unattended human work.

## Live pages

- **Existing fixtures** — Pass `playwright, browser, attach: true, testInfo` to `review()`. Use the fixture page inside the callback. Label it with `stop.nameContext(page.context(), 'Reader')`. The runner keeps ownership.
- **Managed contexts** — Pass `playwright, roles, contextOptions` keyed by role ID as in `$WATCHPOINT/examples/sessions.cjs`. Use separate contexts even for the same account when later state must stay independent. Use `page.context().newPage()` for shared state. Popups and tabs appear automatically. Leave the inspected pages open through the stop.
- **Browser controls** — Keep native Playwright routing, offline, clock and permission calls on the intended page or context. Use Chromium or Chrome for CDP and touch swipes. Firefox and WebKit support viewer taps. Report unsupported behavior explicitly. Never substitute screenshots for live pages.
- **Revisions** — Tracked external browsers and opaque options such as storage state require a nonsecret `browserRevision`. Bump it for meaningful fixture or dynamic changes. Never hash credentials into it. See `$WATCHPOINT/docs/live-revisions.md`.

Run [tracked review](reviews.md) after the suite is built. Keep evidence private and outside version control.
