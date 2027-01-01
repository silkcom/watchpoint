# Connect a test

The CLI cannot add checkpoints to plain tests. Use the host's conventions or adapt [the behavior](../examples/publish.behavior.md) and [the spec](../examples/publish.spec.cjs). This standalone example uses an in-memory page. To try it in a disposable CommonJS Playwright project with the adapter and Chromium installed:

```sh
mkdir -p tests
cp -n "$WATCHPOINT"/skills/watchpoint/examples/publish.* tests/
node "$WATCHPOINT/cli.cjs" --headless -- npx --no-install playwright test tests/publish.spec.cjs --workers=1
```

## Adapt an existing test

1. Keep one behavior file per workflow. Give each step a stable ID and pin its reviewed wording separately. The sample pins the SHA-256 of one trimmed block with LF line endings. For multiple steps check IDs, order and revisions before setup. On drift, report file, line and ID. Review the changed behavior and corresponding assertions before updating the pin. Never auto-accept current text.
2. Move existing actions and hard assertions into a shared function. Use host fixtures without `WP_DESKTOP` and role pages from `review()` with it. Preserve isolation, timeouts and failure propagation. See `$WATCHPOINT/examples/pair.cjs` for multiple roles.
3. Pass the full ordered `outline` and helper paths in `sources`. Await `stop.plan?.(rows)` before each group. Read activity text from the file. Record only safe details. Stop after visible changes. Label an outcome verified only after its assertion passes. Put visual questions in `lookFor`.
4. For human tasks declare `humanRequired: true`, await `stop.handoff(...)`, then assert the result. Check exclusions before setup even when bypassing the adapter. Skip explicitly under `WP_AUTOMATED_ONLY=1`. Otherwise reject unattended human work.

Run [tracked review](reviews.md) after the suite is built. Keep report directories private and outside version control.
