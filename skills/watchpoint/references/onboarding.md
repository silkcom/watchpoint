# Onboard a project

1. Inspect Playwright configs, project scripts, fixtures and existing behavior helpers. Run the project's discovery command for every config. For example, from an npm host:

   ```sh
   npx --no-install playwright test --list
   ```

2. Map each suite and title to its project, role, fixture, source, behavior file and stable review key. Check source and runner reports for skips and blocked cases. Choose one browser per run. Include its name in the review key. Match the selected project to `--browser chromium` (default), `firefox`, `webkit` or `chrome` (installed Chrome).
3. Start with one representative workflow. Read what the assertions actually prove. Agree on missing expectations before extending coverage. [Integrate](integration.md) and compare automated results before and after. Apply the pattern across the suite before the review pass.
4. [Review and reconcile](reviews.md). Compare final listings and results with the original inventory or agreed feature plan. Explain removals and replacements. Include cases that never reached Watchpoint.

## Observe without editing

From the host root check `node -p "require('playwright/package.json').version"` and `npx --no-install playwright --version`. The verified setup uses 1.66.1 for both packages on macOS with a graphical session. Install Chromium for the viewer plus the required engines with `npx --no-install playwright install chromium firefox webkit`. See `$WATCHPOINT/docs/live-verification.md`.

```sh
node "$WATCHPOINT/cli.cjs" --watch --browser firefox -- npx --no-install playwright test tests/example.spec.ts --project=firefox --workers=1
```

Choose the actual spec and project name. Check `use.browserName` and `use.channel` in the Playwright config. A project named “Mobile Safari” may use WebKit. Chrome uses Chromium with `channel: 'chrome'`. A device preset alone does not select an engine.

Watch uses the selected browser through the connected fixture. Project launch options do not carry over. Separately launched browsers are outside the connection. Fast pages can disappear before a frame arrives. The runner controls teardown. For checkpoints, approval or failure inspection before teardown, use [live integration](integration.md).

## Missing integration

Use the host's package manager. With Node 22+, npm and an existing Playwright Test project, choose the matching adapter.

```sh
# Source checkout
npm install --save-dev "$WATCHPOINT/packages/playwright"
# OR staged kit
npm install --save-dev "$WATCHPOINT/adapter.tgz"
```

Only for the embedded viewer on Apple silicon macOS 15+, check for `$WATCHPOINT/probe/build/Watchpoint.app/Contents/MacOS/Watchpoint`. If absent, follow “Build the macOS desktop” in the checkout README. Continue planning and automated checks without the desktop. Document exact launch commands and unsupported cases in the host.
