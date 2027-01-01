# Connect a test

The CLI cannot add checkpoints to plain tests. Use the host's conventions or adapt [the behavior](../examples/publish.behavior.md) and [the spec](../examples/publish.spec.cjs). This standalone example uses an in-memory page. To try it in a disposable CommonJS Playwright project with the adapter and Chromium installed:

```sh
mkdir -p tests
cp -n "$WATCHPOINT"/skills/watchpoint/examples/publish.* tests/
node "$WATCHPOINT/cli.cjs" --headless -- npx --no-install playwright test tests/publish.spec.cjs --workers=1
```

## Adapt an existing test

1. Keep one behavior file per workflow. Give each step a stable ID and pin its reviewed wording separately. The sample pins the SHA-256 of one trimmed block with LF line endings. For multiple steps check IDs, order and revisions before setup. On drift, report file, line and ID. Review the changed behavior and corresponding assertions before updating the pin. Never auto-accept current text.
2. Share one function for actions and hard assertions. With `--live` the CLI sets `WP_LIVE=1` and `WP_DESKTOP=live`. Pass the fixture’s `browser`, `attach: true` and `testInfo` to `review()`. Use the fixture page in the callback and label it via `stop.nameContext(page.context(), 'Reader')`. Keep failures inside this callback for inspection. Match the fixture to `--browser` and select Chrome with `use.channel: 'chrome'`. For managed runs pass the full `playwright` module. Reserve CDP and viewer swipes for Chromium or Chrome. Firefox and WebKit support touch taps. Without `WP_DESKTOP`, run the same actions directly. Embedded review supplies its own role pages.
3. Pass the full ordered `outline` and helper paths in `sources`. Await `stop.plan?.(rows)` before each group. Read activity text from the file. Record only safe details. Stop after visible changes. Label an outcome verified only after its assertion passes. Put visual questions in `lookFor`.
4. For human tasks declare `humanRequired: true`, await `stop.handoff(...)`, then assert the result. Check exclusions before setup even when bypassing the adapter. Skip explicitly under `WP_AUTOMATED_ONLY=1`. Otherwise reject unattended human work.

For managed live contexts use `roles` and per-role `contextOptions`, as in `$WATCHPOINT/examples/sessions.cjs`. Popups and extra pages appear automatically. Tracked external browsers, attachment and opaque settings such as storage state require a nonsecret `browserRevision`. Bump it for meaningful fixture or dynamic changes. See `$WATCHPOINT/docs/live-revisions.md` and `$WATCHPOINT/docs/live-migration.md`.

Run [tracked review](reviews.md) after the suite is built. Keep report directories private and outside version control.
