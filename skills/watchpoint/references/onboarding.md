# Onboard a project

1. Inspect Playwright configs, project scripts, fixtures and existing behavior helpers. Run the project's discovery command for every config. For example, from an npm host:

   ```sh
   npx --no-install playwright test --list
   ```

2. Map each suite and title to its project, role, fixture, source, behavior file and stable review key. Check source and runner reports for skips and blocked cases. Desktop review uses embedded Chromium on Apple silicon macOS 15+. Keep Firefox and WebKit coverage in the ordinary suite. Record those cases separately.
3. Start with one representative workflow. Read what the assertions actually prove. Agree on missing expectations before extending coverage. [Integrate](integration.md) and compare automated results before and after. Apply the pattern across the suite before the review pass.
4. [Review and reconcile](reviews.md). Compare final listings and results with the original inventory or agreed feature plan. Explain removals and replacements. Include cases that never reached Watchpoint.

## Missing integration

Use the host's package manager. With Node 22+, npm and an existing Playwright Test project, choose the matching adapter.

```sh
# Source checkout
npm install --save-dev "$WATCHPOINT/packages/playwright"
# OR staged kit
npm install --save-dev "$WATCHPOINT/adapter.tgz"
```

Check for `$WATCHPOINT/probe/build/Watchpoint.app/Contents/MacOS/Watchpoint`. If absent, follow “Build the macOS desktop” in the checkout README. Continue planning and automated checks without the desktop. Document exact launch commands and unsupported cases in the host.
