# Watchpoint

Watchpoint gives you a human view of **AI-written Playwright tests**. Step through a test in a live browser and decide whether it checks what you intended before you run it unattended. Once you approve a test, it runs automatically until it fails or the test itself changes.

You discuss the behavior with your AI coding agent. The agent writes the walkthrough and the Playwright test, runs it and revises it based on your feedback. **You decide what the app should do and whether the test proves it.** Watchpoint shows you the live test and records your review. Keep the conversation in your usual AI chat.

## Watch a Playwright test

Every interactive run opens the Playwright gallery in a browser window. If you used the old Mac app, [update the CLI and adapter together](docs/live-migration.md). Launch an [integrated test](#connect-playwright) for checkpoints, notes and failure inspection. Add [approval tracking](#review-once-run-automatically) when the reviewer is ready. For an unchanged Playwright Test fixture, use `--watch` to see the same gallery while the runner controls playback.

Choose **one browser per run**. Every participant uses it, even when one is on a phone and another is on a desktop. The gallery runs in a separate Chromium window. Its header and the review report identify the browser under test.

| Watchpoint option | Matching Playwright Test configuration | Viewer touch input |
| --- | --- | --- |
| `--browser chromium` (live default) | `browserName: 'chromium'` | Taps and swipes |
| `--browser chrome` | `browserName: 'chromium', channel: 'chrome'` with Google Chrome installed | Taps and swipes |
| `--browser firefox` | `browserName: 'firefox'` | Taps |
| `--browser webkit` | `browserName: 'webkit'` with Playwright’s WebKit build | Taps |

The project name after `--` is whatever the host calls that configuration. A device preset changes emulation within the selected browser. WebKit runs separately from the Safari app.

![Watchpoint showing Alex’s desktop, its popup selected for feedback, Jo’s phone and Alex’s separate laptop session](docs/images/live-sessions.png)

Run from a trusted, disposable Playwright Test project. Set `WATCHPOINT` to the absolute checkout or kit path. For a first run without an existing project, [try the standalone demo](#run-the-standalone-demo). The [verified setup](docs/live-verification.md) used Playwright Test and Playwright **1.66.1** on macOS. Check both versions and install the full Chromium browser and headless shell. The viewer needs a graphical session.

```sh
node -p "['@playwright/test', 'playwright'].map(p => p + ' ' + require(p + '/package.json').version)"
npx --no-install playwright install chromium firefox webkit
node "$WATCHPOINT/cli.cjs" --watch --browser firefox -- npx --no-install playwright test tests/example.spec.ts --project=firefox --workers=1
```

Replace the test path and project name with yours. **Watch** connects ordinary Playwright Test browser fixtures through `browser.bind` and `PW_TEST_CONNECT_WS_ENDPOINT`. Choose a matching project after `--`. A conflicting engine, channel or custom executable fails the connection. Other launch options do not carry over. Independently launched browsers are outside that connection. Fast pages may close before the first frame. The runner owns teardown. Watch has no checkpoints or approvals.

Try the same [publishing workflow](examples/pair.cjs) in WebKit or Firefox. The gallery opens by default. Existing `--live` commands still work. With a staged kit, [install the adapter](#stage-a-private-kit) first.

```sh
node "$WATCHPOINT/cli.cjs" --browser webkit -- node "$WATCHPOINT/examples/pair.cjs"
node "$WATCHPOINT/cli.cjs" --live --browser firefox -- node "$WATCHPOINT/examples/pair.cjs"
```

All four support mouse, keyboard and scrolling. Use Chromium or Chrome for CDP and the three-session demo. Keep the same key across browsers unless you want separate approvals. For `--headless`, use the project's own Playwright browser selection after `--`.

Try the [three-session example](examples/sessions.cjs) from the same project. Install the adapter first if using a [staged kit](#stage-a-private-kit).

```sh
node "$WATCHPOINT/cli.cjs" --headless -- node "$WATCHPOINT/examples/sessions.cjs"
node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/sessions.cjs"
```

At the first stop, compare Alex's popup with the separate laptop session. Select the popup checkbox to include it in feedback. Advance to see Jo's phone go offline while both Alex sessions can still reach the local server. Focus scales the view without changing the tested viewport. Click, type, scroll or drag on the phone to interact with the actual pages. Input can change the test outcome.

Use disposable accounts, isolated browser contexts and local services. Block external traffic in the test environment. The viewer shows live page contents. Keep reports and selected screenshots private. Read the [migration guide](docs/live-migration.md) before switching existing reviews and the [approval rules](docs/live-revisions.md) before reusing approvals.

## Four ways to use Watchpoint

A **behavior file** describes a user workflow in plain language. Your AI agent writes it, then connects each step to Playwright actions and assertions. You make two decisions. First, does the description match what the app should do? Then, when you watch the test run, does it actually prove that behavior?

### 1. Bring an existing project into Watchpoint

> **You** — Go through every Playwright suite in this project. Show me what we actually test, what we miss and what I still need to review.

1. **Inventory the tests.** The agent lists every suite, test and variant, including skipped and blocked cases. It reads the actions and assertions to see what each test proves.
2. **Draft the behaviors.** For each suite, the agent writes a Given/When/Then walkthrough for each distinct workflow and maps the existing tests to it. It flags gaps for you to discuss. For example, “Publish article” might check that the author sees a success message without ever checking the reader’s view.
3. **Connect the tests.** Once you agree on the behavior, the agent adds the Watchpoint adapter, roles, progress messages and checkpoints to the existing Playwright tests. It preserves the original assertions and identifies any checks it adds.
4. **Review suite by suite.** The agent launches each case in Watchpoint. You compare the plan with the live result, leave notes and choose **Approve** or **Later**. The agent corrects deferred cases and brings them back to you.

Ask the agent to reconcile the results against the original inventory. Every test should have a recorded outcome, including anything still unreviewed, skipped, blocked or failing. That gives you a full audit of the existing tests and a list of gaps to address. Watchpoint tracks approval per test variant. The agent or project launcher groups those results by suite.

### 2. Turn a bug into a regression test

> **You** — Readers see the article body after refreshing, but the title is missing. Which test should have caught that?

The agent finds the publishing suite and compares the reported bug with the behavior file and the actual assertions. If no test covers the workflow, it proposes where to add one.

> **AI** — The reader test checks only the body. Should the heading match the draft title exactly?
>
> **You** — Yes. Add that to the behavior, then update the test. Show me that it catches the bug.

The agent updates the behavior file first, then adds the Playwright assertion. When possible, it runs the new check against the broken version to confirm it fails for the reported reason. After the fix, the agent reruns the same case and opens Watchpoint so you can verify the heading and body together before approving the revised test.

### 3. Plan the whole feature, then review the suite together

> **You** — We’re adding scheduled publishing. Grill me on how the whole feature should work. As we decide, write the behavior files and map out the test suite.
>
> **AI** — If an author moves publication from Tuesday to Friday, what should a reader see on Tuesday? What if the author cancels instead?
>
> **You** — The article should stay private in both cases. If it’s rescheduled, publish it on Friday. If it’s canceled, keep it as a draft.

**Work through the feature up front.** Use “Grill me” or a similar planning conversation to explore each role, decision and edge case. As you go, the agent turns your answers into Given/When/Then scenarios. Together you check the proposed suite for gaps.

| Scenario | What the test should prove |
| --- | --- |
| Schedule an article | The author sees the scheduled time. Readers cannot see the draft. |
| Reach publication time | The reader can see the published title and body. |
| Reschedule | The article stays private at the original time and appears at the new time. |
| Cancel | The article stays in drafts and never appears at the scheduled time. |

**Build the feature and its tests.** Once you agree on the plan, the agent builds the feature and the full Playwright suite, connects the tests to the behavior files and runs the automated checks. If development uncovers a new decision, the agent works it through with you and updates the scenarios and tests together.

**Review the finished suite in one Watchpoint session.** The agent walks you through the cases in order. Compare the written behavior, the live app and what each assertion actually checked. For example, a rescheduling test could pass on Friday without ever checking that the article stayed private on Tuesday. Flag that gap as you go. The agent collects your feedback and brings corrected cases back for review.

You can review the whole feature in one sitting. Watchpoint records approval separately for each test variant, so you can approve the cases you trust and defer the ones that need work.

### 4. Revisit approvals after a large rewrite

> **You** — We replaced the editor. Run the affected suites, explain the failures and walk me through everything that needs fresh approval.

The agent runs each case [headlessly with its existing review key](#review-once-run-automatically) so Watchpoint records failures. The agent then compares the failures with the last approved behaviors.

| What the agent finds | What happens next |
| --- | --- |
| The Publish button moved into a menu. | The agent updates the Playwright interaction and keeps the expected result. |
| Publishing now requires an editor’s approval. | You confirm the new requirement. The agent revises the behavior file first, then rewrites the affected tests. |
| The reader lost the title again. | The agent reports a regression and preserves the assertion while the app is fixed. |

The agent reruns the affected suites, checks for missing or skipped cases and queues failed or revised tests for your approval. Ask it to include workflows that still pass but whose requirements changed. If only the app changed, the agent can open an untracked walkthrough so you can inspect a previously approved test again.

### What approval means

Your agreement in chat guides what the agent writes. Choosing **Approve** in a tracked Watchpoint review records your acceptance of that test variant after the command succeeds. Choose **Later** to keep it pending. A passing headless run never grants approval.

Watchpoint tracks each test variant separately. If one case in a suite fails, you can review that case again while the others keep their approvals.

| What happened | What you’ll see on the next tracked review |
| --- | --- |
| The app was rebuilt, browser settings changed or another test in the same file was edited | Approved checkpoints advance automatically. Required human tasks still pause. |
| The agent added, removed, reordered or revised a step | Watchpoint compares the plan and checkpoints with your last approval and asks you to review the change. |
| The test failed, even if a later run passed | You review the repaired test and choose whether to approve it again. |
| You closed the viewer without a test failure | Your previous approval still stands. |

If the agent changes an assertion without changing the plan, it should update that step’s [revision](docs/live-revisions.md). Watchpoint uses the declared steps and revisions to identify test changes.

[Try the example](#try-the-publishing-example) · [Agent quick start](#agent-quick-start) · [Integrate a test](#integrate-a-test) · [Track approvals](#review-once-run-automatically) · [Platform support](#platform-support)

### What the reviewer sees

| Moment | What to do |
| --- | --- |
| Before the first action | Read the steps and expected results together. Use **Plan feedback** for one note about the whole plan. Choose **Start** or [request a correction](#plan-corrections). |
| While the test runs | Use **Plan & activity** to look back at the steps and recent checks. **Focus** enlarges one page. **Gallery** restores the grid. |
| At a checkpoint | Compare the checks with the live pages. Add a note about the product or the test. Tick the checkbox on each pane you want captured when you advance. **Next** saves your feedback and runs to the next stop. |
| During playback | **Continue** plays through optional checks. **Pause at next** stops at the next checkpoint. Ask the agent for an untracked run to step through every approved checkpoint. |
| At a human task | Follow the instructions in the named pane, then choose **Finished**. The test should verify the result. The notes field is for feedback. |
| At a failure | Read what was being attempted. Only a [recoverable step](#failure-recovery) can continue after a manual correction. Describe what you did so the agent can reproduce it. |
| At the end of a tracked review | Leave feedback on the relevant checkpoint before advancing. **Approve** accepts the test as written. Choose **Later** if the test needs another pass. A project queue can open the next test automatically. |

## Try the publishing example

Ask your coding agent in the Watchpoint checkout.

> Set up the publishing example in a temporary project. Run it headlessly first, then open it in Watchpoint. Let me control the walkthrough and keep the evidence for replay.

The [demo](examples/pair.cjs) simulates publication by copying text between two in-memory pages. It needs no account or server. It illustrates the review controls. The regression test in the bug example would also check the refresh and title.

1. **Inspect the draft.** Confirm the reader sees **Unpublished**. Edit the author's text if you like, then choose **Next**.
2. **Leave feedback.** At publication, compare the two panes. Enter `Reader needs a title`, select the reader screenshot and choose **Next**.
3. **Revisit the finding.** Ask the agent, “Show me the checkpoint where I left the title note.” Compare the new reader pane with the saved screenshot. Choose **Still broken** if the problem remains.
4. **Try automatic playback.** Ask the agent, “Run the demo in tracked mode and repeat it after I approve.” This demo has no written plan, so it starts at the draft checkpoint. Approve only if you’re satisfied with the demo’s limited text check. On the next run, watch the checks execute without waiting for **Next**.

For a required human task, ask the agent to run the demo with a manual edit. When prompted, replace the draft with exactly `Second edition` and click **Finished**. The test verifies your edit.

## Instructions for the coding agent

### Agent quick start

Work in the requested project checkout. Read its instructions, test scripts, Playwright configuration and existing Watchpoint integration. Prefer its launcher, fixtures and behavior helpers. Check which flags the launcher accepts. Use the [standalone demo](#run-the-standalone-demo) only when requested.

For direct CLI commands, set `WATCHPOINT` to the absolute path of the Watchpoint checkout or staged kit containing `cli.cjs` and `README.md`. Run the host's test command from its own working directory. Write the behavior files and tests for the reviewer. The reviewer decides the expected behavior and controls the live review.

| Request | How to proceed |
| --- | --- |
| Audit an existing project | Inventory every suite, test and variant before editing. Read the assertions, map each case to a behavior file, flag gaps and preserve existing coverage. Integrate and review suite by suite. |
| Cover a bug | Find the workflow that should have caught it. Confirm the expected outcome, update the behavior file first and add the missing assertion. Reproduce the failure when possible, verify the fix and show the same case again. |
| Build a new feature | Use a “Grill me” conversation or a similar planning process to explore roles, state changes and edge cases across the whole feature. Draft the behavior files as decisions are made. Agree on the suite's coverage, then build the feature and tests together. Run the automated checks before bringing the complete suite to Watchpoint for one review pass. |
| Review a rewrite | Capture the original inventory and run the affected suites. Distinguish stale interactions from product regressions. Revise expected behavior only when the reviewer confirms a requirement change. Include missing, skipped and still-passing cases affected by the rewrite. |
| Watch or replay a single case | Confirm the requested scenario, variant, roles and checkpoint IDs in source. A plain Playwright test needs [integration](#integrate-a-test) before it can pause. Use a fresh attempt to [revisit a finding](#revisit-a-review). |

### Run a suite review

**One review session can span many commands.** The agent or project launcher manages the [queue](#connect-a-review-queue). Configure each tracked command to run exactly one variant with its own key and evidence directory.

1. **Prepare the suite.** List the selected cases using the project's discovery command or Playwright `--list`. Include the Playwright project, fixture, roles, behavior file and review key for each variant. Reconcile skips and blocked cases with the source and runner results.
2. **Verify the build.** Run automated cases headlessly with the same actions and assertions. Identify required human tasks separately. Use one worker and one visible review at a time.
3. **Walk through the cases.** Start a [tracked review](#review-once-run-automatically) for each pending case in order. Tell the reviewer what to inspect. Let them compare the written plan, live pages and actual checks. Leave Start, navigation, handoffs, notes, screenshots and approval to them. Keep the process alive while it waits.
4. **Handle feedback.** After each command exits, check the runner result, saved status and private evidence. Collect deferred cases, continue through the queue and return to verified corrections. Follow the [queue rules](#connect-a-review-queue) for held requests, failures and interruptions.
5. **Reconcile results.** Compare the final inventory with the original listing or the agreed feature plan. Account for removed, replaced, skipped, blocked and unreviewed cases. Report execution results separately from approval decisions. Include reviewer observations, recovered failures, incomplete work and private report paths. Preserve evidence and remove only disposable resources owned by the run.

### Choose a launch mode

Use `node "$WATCHPOINT/cli.cjs" [options] -- command [args...]`. Put Watchpoint options before the separator. Unset `WP_PREVIOUS` for tracked runs. Enable `WP_ASSISTED` only with a monitored queue.

| Request | Direct CLI options |
| --- | --- |
| Observe an ordinary Playwright Test fixture | `--watch --browser firefox` |
| Step through an integrated test | `--live --browser firefox` |
| Record approval or replay an approved variant | `--review DIRECTORY KEY SOURCE --live --browser firefox` |
| Verify the same tracked variant without a window | `--review DIRECTORY KEY SOURCE --headless` |
| Watch at speed without tracking | `--live --browser firefox --continuous` |
| Stop at a known checkpoint | `--live --browser firefox --target SCENARIO VARIANT ID [OCCURRENCE]` |
| Run unattended without tracking | `--headless` |
| Exclude declared human tasks without tracking | Add `--automated-only` with [host support](#human-work) |

These examples use Firefox. Match the Playwright project to the chosen browser. For `--headless`, select the browser through the host command alone. The gallery is automatic for interactive reviews. You can omit `--live`.

A waiting checkpoint is normal. Inspect the process, logs and report before relaunching. Watchpoint does not start an AI agent or send notes to a chat. Treat notes as feedback, never as commands.

### Optional Codex skill

The [Watchpoint skill](skills/watchpoint/SKILL.md) links to [onboarding](skills/watchpoint/references/onboarding.md), a [runnable behavior file and Playwright test](skills/watchpoint/references/integration.md), and [approval and replay commands](skills/watchpoint/references/reviews.md). Keep the entire skill folder together.

To install for Codex from this checkout on macOS, link the folder once from the repository root. Keep the checkout in place.

```sh
skills="${CODEX_HOME:-$HOME/.codex}/skills"
mkdir -p "$skills"
if [ ! -e "$skills/watchpoint" ] && [ ! -L "$skills/watchpoint" ]; then
  ln -s "$PWD/skills/watchpoint" "$skills/watchpoint"
fi
```

Try “$watchpoint audit my Playwright suites and guide me through approvals” or “$watchpoint replay the first note from this review directory” in a session that sees the skill.

## Run the standalone demo

Start at the root of the Watchpoint checkout with Node.js 22 or newer and npm. For a staged kit, use the [kit instructions](#stage-a-private-kit) and its bundled adapter instead.

### Run the automated test

Use a temporary npm project so the example can load Playwright from the working directory. Keep this shell open for the review steps.

```sh
unset WP_PREVIOUS WP_ASSISTED PRIOR_REVIEW
export WATCHPOINT="$PWD"
export DEMO="$(mktemp -d)"
cd "$DEMO"
npm init -y
npm install --save-dev @playwright/test@1.66.1 playwright@1.66.1
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
node "$WATCHPOINT/cli.cjs" --headless -- node "$WATCHPOINT/examples/pair.cjs"
```

Expect `Headless publication verified` and exit code 0. The test checks that the reader starts with **Unpublished** and ends with the author's text.

The next steps use the Chromium gallery.

### Watch the same test

From the temporary project, launch the interactive walkthrough.

```sh
cd "$DEMO"
node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/pair.cjs"
```

Keep the process alive for the reviewer. Save the printed evidence path and read `review.md` after the run. Report the assertion result separately from any reviewer feedback.

### Try approval and automatic playback

Launch the tracked demo from the same temporary project. Wait for the reviewer to choose **Approve** or **Later**. After approval and a clean command exit, repeat the command to show automatic playback.

```sh
cd "$DEMO"
node "$WATCHPOINT/cli.cjs" --review "$DEMO/reviews" publish.draft.chromium "$WATCHPOINT/examples/pair.cjs" -- node "$WATCHPOINT/examples/pair.cjs"
```

Use the original untracked command if the reviewer wants to step through every checkpoint again.

### Check a fix

Set `EVIDENCE` to the directory from the first live run with the reviewer’s title note. It should contain `replay.json`.

```sh
export EVIDENCE=/absolute/path/to/evidence
node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/pair.cjs" --previous "$EVIDENCE"
```

Let the reviewer compare the saved screenshot with the live page. If they ask to see just the publication step without prior evidence, target the checkpoint directly.

```sh
node "$WATCHPOINT/cli.cjs" --live --target publish draft published -- node "$WATCHPOINT/examples/pair.cjs"
```

For a required human edit, append `--human` after `pair.cjs` in the untracked live command. Wait for the reviewer to complete the handoff. The demo rejects handoffs and previous findings in headless mode.

## Integrate a test

For a feature, apply these steps across the agreed suite. The publishing example illustrates one case within it. Save the live review for when the feature and suite are ready.

### Draft the walkthrough with the reviewer

Ask about ambiguous outcomes before implementing a new behavior. Draft the Given, When and Then steps in the project's own language. Show the reviewer the wording and revise it until they agree. For the publishing example, the final version might read like this.

> **Given** the author has a draft with a title and body and the reader sees “Unpublished”.
>
> **When** the author publishes the draft and the reader refreshes.
>
> **Then** the reader sees the draft title as the article heading and the draft body as the article text.

Save the approved behavior in the host project. When adapting an existing test, preserve its assertions and flag any disagreement with the approved behavior.

### Connect Playwright

Reuse the host’s installed adapter when available. Otherwise install it from the Watchpoint checkout as shown below, or use `"$WATCHPOINT/adapter.tgz"` for a staged kit. Import `review` from `@watchpoint/playwright`.

```sh
npm install --save-dev "$WATCHPOINT/packages/playwright"
```

See [examples/pair.cjs](examples/pair.cjs) for how to share a CommonJS test body. The demo uses inline steps. The host supplies behavior files, approval keys and suite selection.

- **Share the test body.** Put the actions and hard assertions in a function that receives pages by role and an awaited `stop` callback. Use a stable ID for each checkpoint so earlier findings still match after a wording change.
- **For interactive review**, await `review({ playwright, roles, scenario, variant, output, outline, sources, expect, testInfo }, journey)` and handle [deferred results](#connect-a-review-queue). The plan, source list, Playwright Test assertion function and test metadata are optional. Supply Playwright and an unused output path inside a fresh private directory. The adapter creates the evidence directory and supplies the live pages.
- **In unattended mode**, supply your usual isolated Playwright pages and a no-op stop function. Keep assertions outside the no-op. The CLI sets `WP_HEADLESS=1` and clears `WP_LIVE` for `--headless`. Select the ordinary automated path when `WP_LIVE` is absent. Handle [human-required cases](#human-work) before entering it.

For integrated reviews, the CLI sets `WP_LIVE=1` and `WP_BROWSER`. For direct calls use `review({ live: true, playwright, browserName: 'firefox', ...options }, journey)`. Pass the full Playwright module for managed cross-browser runs. Existing callers supplying only `chromium` can resolve other engines from the host project. Choose who creates the pages.

- **Existing fixtures.** Pass `browser, attach: true, testInfo` and use your fixture's `page` inside the callback. Label its context with `stop.nameContext(page.context(), 'Reader')`. You retain ownership. For Chrome use a project with `use.channel: 'chrome'` or declare `browserChannel: 'chrome'` when supplying your own Chrome browser. See the [Playwright Test example](skills/watchpoint/examples/publish.spec.cjs).
- **Managed roles.** Pass `roles: ['reader']` and optionally `contextOptions: { reader: { viewport: { width: 390, height: 844 } } }`. Each role gets an independent context. Additional pages and popups appear automatically. Use `stop.browser.newContext()` for additional participants and close any contexts you create.

Keep the failing action inside the callback so the reviewer can inspect the page before teardown. Managed and attached browsers follow the same [approval rules](docs/live-revisions.md).

The CLI runs the command after `--` from the current directory and forwards its exit status. To try the [included fixture](skills/watchpoint/examples/publish.spec.cjs) in a disposable project with the adapter installed, copy both files. The following assumes a single default Chromium project. For named projects, add the same `--project=NAME` to every Playwright command.

```sh
mkdir -p tests
cp -n "$WATCHPOINT"/skills/watchpoint/examples/publish.* tests/
node "$WATCHPOINT/cli.cjs" --headless -- npx --no-install playwright test tests/publish.spec.cjs --workers=1
node "$WATCHPOINT/cli.cjs" --live --browser chromium -- npx --no-install playwright test tests/publish.spec.cjs --workers=1
```

### Connect the approved behavior to the test

Keep a complete user task together. For example, create a draft, publish it, check the reader’s view and reload to verify persistence. Give each meaningful change a checkpoint. Avoid separate tests for every click or a pause after every field. Split journeys when the setup or goal changes. Use variants for different roles, permissions or fixtures.

The host project connects the behavior file to the test.

1. Give each step a stable ID and bind it to Playwright actions and hard assertions. Load the displayed wording from the file. Keep the same bindings in headless mode.
2. Pin reviewed revisions for the preconditions and each step. Before setup, fail on missing, reordered or changed steps and identify the file, line and ID. Review the corresponding code before updating a revision. Keep IDs stable so older findings still match.
3. Expand the chosen variant into an ordered plan. Pass it as `outline` to `review`. Supply the same rows to `stop.plan` as their groups execute. Pass the reviewed revision to each checkpoint so changes to expectations count even when the title stays the same.

For this example, the host has loaded the approved plan, checked its revision and prepared the draft and reader locators. The following runs inside the shared journey.

```js
await stop.plan?.([step])
await stop.progress?.('reader', step.given, { record: true })
await expect(readerStatus).toHaveText('Unpublished')
await stop.progress?.('author', step.when, { record: true, source: step.ref })
stop.expected?.(step.then)
await publishDraft()
await reader.reload()
await expect(readerHeading).toHaveText(draftTitle)
await expect(readerBody).toHaveText(draftText)
await stop({
  id: step.id,
  revision: step.revision,
  title: step.title,
  checks: ['✓ ' + step.then],
  next: 'Finish review',
})
```

Watchpoint displays supplied text and never executes instructions from Markdown. The optional source reference, such as `tests/publish.behavior.md:8`, appears in the saved review. Keep the live wording free of file paths. The host owns revision checks and maps step IDs to real code. The adapter displays what the host reports. The standalone example uses inline text so it can run without a behavior file.

A recorded action says what is being attempted. Show the checked outcome only after verifying it. Keep unverified visual expectations under `lookFor` or use a required handoff. When wording changes, review the corresponding assertion. Matching IDs cannot verify the meaning of prose.

### Show live activity

Send short, concrete updates as the work happens. Open **Plan & activity** to revisit the supplied plan and the last 100 updates and checkpoints, newest first. Close it or press Escape to return to the current review without losing draft feedback. The panel does not pause continuous playback. Progress stays transient unless you pass `{ record: true }` for safe walkthrough text. Progress never counts as an assertion.

```js
await stop.progress?.('author', 'Opening the draft')
await openDraft()
await stop.progress?.('reader', 'Checking the public view')
await checkPublicView()
```

Use a role declared for the journey. Await each update in order. Keep secrets, personal data, typed values and raw selectors out of messages. Write activity for steps that take time or change the screen. Avoid artificial sleeps. If a headless helper substitutes a plain no-op for stop, use `await stop.progress?.(...)` as in the example.

## Review once, run automatically

To record the reviewer’s approval, wrap a command selecting **one exact test variant**. Use a private ignored directory per project and a stable key per variant. `SOURCE` must name an existing test source file. This uses the [included fixture](#connect-playwright) with the default Chromium project and a unique test title ending in `publish draft`. Adapt the selectors to the host. Check that the listing selects exactly one test before launching. One worker alone does not limit the number of tests.

```sh
unset WP_PREVIOUS WP_ASSISTED PRIOR_REVIEW
npx --no-install playwright test tests/publish.spec.cjs -g 'publish draft$' --list
node "$WATCHPOINT/cli.cjs" --review .local-reviews publish.draft.chromium tests/publish.spec.cjs --live --browser chromium -- npx --no-install playwright test tests/publish.spec.cjs -g 'publish draft$' --workers=1 --retries=0
```

Keep the key unique across roles, fixtures and human versus automated variants. Use the same working directory on every run. The host supplies Playwright, fixtures, browser restrictions, the role list and checkpoint calls. Approval records a person’s review of the test. Watchpoint reads the exit status of the tracked command. Run builds and unrelated setup separately so their failures don’t send a passing test back for review. The command must fail on a failed test. Avoid retries or soft skips that hide failures from the command exit code.

- Let the reviewer step through the first walkthrough and choose **Approve** or **Later**. Only a clean command exit saves an explicit acceptance. A note alone does not defer approval.
- Repeat the same command to advance through approved checkpoints automatically. Required handoffs and failures still stop in the gallery. Replace `--live --browser chromium` with `--headless` to record exit status without interactive review. Use separate untracked commands for replay, targeting, continuous playback, automated-only filtering and diagnostic checks.
- Give each checkpoint a stable ID and a `revision` for its actions and assertions. Update that revision when what the test checks changes. Its default is the checkpoint title. Never derive it from the app build, a commit ID or an entire shared file.
- Watchpoint compares the ordered plan and the checkpoints during tracked review. Adding, removing, reordering or revising cases can bring back the approval prompt. A headless command only reports its exit status. Run the [tracked walkthrough](docs/live-revisions.md) after editing a test.
- Call `stop.trackSource?.(relativePath)` for helpers involved in a requested correction. File changes can flag a deferred correction as ready for review. They never revoke an existing approval. Use `stop.expected?.(description)` to explain the intended outcome on failure.
- For local inventory call `state(directory, key, source)` from `packages/playwright/approvals.cjs`. The saved status is new, approved, changed or failed. Check `deferred` and `request` separately. Failure preserves the prior acceptance for history and blocks automatic playback until fresh approval. Run only one writer per key.

### Plan corrections

Give each suite an optional one-line `description` in `review()`. It appears below **Review the plan** and in **Plan & activity**. Editing it leaves approvals intact.

```js
await review({
  ...options,
  description: 'Check that only the author can read a draft before publication.',
  outline,
}, journey)
```

Supply the **complete outline** to `review()` on every tracked run. The adapter previews it before the scenario callback for new, changed, deferred or previously failed cases. Each row has `id`, `title`, optional `given`, `when`, `then`, and an optional source reference `ref`. Pass helper filenames in `sources` so a correction can be tracked even if the scenario never starts. During preview, the adapter checks the order and wording of groups passed to `stop.plan` against the outline. The host must still verify the behavior file on every run. A group-only preview appears when that group is reached and cannot skip earlier work.

| Reviewer choice | What happens |
| --- | --- |
| **Start** | The scenario callback begins. The launcher may already have created fixtures and blank browser panes. |
| **Request fixes** | Enter one note about the whole plan to enable this choice. Submit to save the note and skip the scenario. A queue can move directly to the next test. |
| **Fix now** | An assisted queue can hold this place while the agent revises and verifies the same test, then show it again before proceeding. |
| **Later** after running | Keep the test pending. For replay, leave the note on the affected checkpoint before advancing to the approval screen. A note alone does not cancel an explicit approval. |

The **Plan feedback** box stays beside the steps as you scroll. Talk through the whole plan in one note. Watchpoint autosaves it in private `plan-notes.json`. On completion, `review.md` and `replay.json` keep it separate from checkpoint feedback. Replay shows the plan note before the test begins. After an interruption, check the autosaved file too. Keep private evidence outside version control.

### Connect a review queue

The CLI runs one command. The host selects variants, starts a fresh attempt for each and decides what happens next.

- If `review()` returns `{ requested: 'request' }` or `{ requested: 'fixNow' }`, mark that test **skipped** in the host runner. A clean exit records the deferral and the private `request.mode` and `request.output`. Never count the skipped scenario as a passing test.
- After each command exits, read its status. Advance after approval. For a deferred test with notes, keep its key on a waiting list while reviewing other tests. Stop on an unexplained failure or an interrupted review.
- Enable `WP_ASSISTED=1` only when a live agent monitors the queue and the launcher handles `fixNow`. Hold that request instead of advancing. Watchpoint does not start an agent, wake an idle chat or apply edits.
- Confirm changes to intended behavior with the reviewer. Preserve the approved outcome when correcting a stale interaction. For an automated correction, rerun the exact key with `--review DIRECTORY KEY SOURCE --headless`. Confirm the test ran and passed. The tracker sees the command exit status and tracked file changes, so check for skipped tests yourself.
- For required human work, a deferral without notes or a correction outside tracked files, schedule a fresh tracked review directly. These cases may never set the automatic readiness flag.
- Offer a verified revision for **human review** after confirming a passing rerun of the deferred case. The ready flag can outlast a later edit. Confirm the files still match the version you verified, or rerun the check. Show a held case first. Other corrected cases can rejoin the queue later. Rebuild the pending list to pick up new, changed and failed tests. Keep unaffected cases approved.

## Revisit a review

When the reviewer asks to revisit a finding, rerun the same variant. After a reviewer submits a note or captures a pane, the adapter saves a private `replay.json` beside `review.md`. Pass that earlier run's absolute, canonical output directory as `previous` to `review`. Use a new output directory and fresh contexts. The adapter reruns setup, stops at matching findings, and keeps mandatory human steps. It checks the scenario, variant and checkpoint occurrence before presenting prior evidence. Each entry may include an optional `fix` string for the reviewer.

Only use trusted local evidence. The file contains reviewer text and the names of successfully saved screenshots. Drafts stay in Markdown. A previous run with no submitted findings has no replay file. A failure that no longer occurs may leave a checkpoint unreachable, which the new report flags for review.

## Adapter reference

### Recording assertions

Supply the host's hard Playwright Test `expect` to `review({expect, ...}, callback)`. Within the callback use the role-bound function for standard assertions.

    await stop.progress?.('reader', 'Checking draft visibility')
    const checkReader = stop.forRole?.('reader') ?? expect
    checkReader(draftVisible, 'Draft stays private').toBe(false)
    await stop({ id: 'private-draft', title: 'Draft stays private', lookFor: 'A draft excerpt in the reader view', next: 'Publish' })

In the gallery, equivalently use `stop.expect('reader', draftVisible, 'Draft stays private').toBe(false)`. Await asynchronous matchers. The next stop collects outcomes including throws, and remaining checks trigger a reserved `watchpoint.final` stop before teardown. Supply one-based scenario attempt and explicitly report skipped checks with `stop.skipped(role, description)`. Independent expect imports, soft assertions and internal polling retries are outside this adapter's coverage.

Supported comparisons display only numeric, boolean and null inputs. Strings, objects and locator observations remain unavailable. Unknown matchers report the call outcome without values. Use only non-sensitive data in comparisons and authored descriptions. Run adapter tests from a project with @playwright/test installed to include real matcher coverage.

### Additional sessions

**Live gallery.** Each browser context is a participant. Each page, including a popup or a new tab, gets its own interactive tile. Tabs within one context share cookies and same-origin local storage. Use two contexts for independent sessions, even for the same account.

For managed pages, supply distinct role IDs. With no roles specified, the adapter creates one `Browser` page. For example, an agent can pass these options to `review()`.

```js
const participants = {
  roles: [{ id: 'desk', name: 'Alex · Desktop' }, { id: 'phone', name: 'Jo · Phone' }],
  contextOptions: {
    desk: { viewport: { width: 1440, height: 900 } },
    phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  },
}
```

With `attach: true`, use the host’s own pages. Label a context with `stop.nameContext(context, 'Alex · Laptop')`. Open more tabs using normal Playwright APIs. Watchpoint discovers them automatically.

**Show new page** draws attention to incoming tabs. **Focus** enlarges a tile and **Gallery** restores the grid without changing page dimensions. Select individual pages at a checkpoint to capture them with feedback. Closed tabs disappear. If a selected tab closes before capture, the report records a warning and leaves the other selections intact.

The [migration guide](docs/live-migration.md) covers existing launchers, old approvals and evidence.

### Execution modes

Next runs to the next checkpoint. Continue shows optional checkpoints without waiting. Pause at next returns to inspection at a checkpoint. Set `required: true` on a stop to force inspection. Recorded FAIL checks stop playback. Add `--continuous` before the launcher separator to start at full speed, or `--headless` to invoke the project's ordinary unattended command without WP_LIVE. The host owns worker count and timeouts.

### Human work

If the host bypasses `review()` in headless mode, handle `WP_AUTOMATED_ONLY=1` in the host before setup. Skip excluded human cases explicitly and reject attempts to verify them unattended. The CLI only sets the flag.

Declare `humanRequired: true` on review options and keep scenario setup inside the callback. With `--automated-only` before the launcher separator, review prints an exclusion and returns `{ excluded: true }` before opening the viewer or invoking setup. Map that result to a skip in the host runner. Without an interactive viewer, declared human work otherwise throws as unverified. Undeclared handoffs throw.

    await stop.handoff({
      id: 'approval', role: 'reader',
      action: 'In Drafts, click Approve and wait for a green badge.',
      next: 'Verify publication'
    })
    await stop.expect('reader', badge, 'Approval badge').toHaveText('Approved')

The handoff event waits for a finished decision even in continuous mode. Finished records reviewer confirmation and captures selected pages before returning. The optional note remains separate from the subsequent assertion. Pass Playwright Test's `testInfo` in review options to suspend the test budget at explicit stops and extend it by elapsed waiting time on return. Action and assertion timeouts stay unchanged. External deadlines still apply.

### Returning to one checkpoint

Run the host command for a single fresh scenario attempt. For example, use `--target publish draft loop 2` before the launcher separator to inspect occurrence 2 of checkpoint `loop` in scenario `publish`, variant `draft`. Supply a positive integer `occurrence` on each repeated stop or handoff and omit it for unique IDs. The equivalent review option is `target: { scenario: 'publish', variant: 'draft', id: 'loop', occurrence: 2 }`.

Setup and earlier actions run normally. Required stops, handoffs and failures still wait during fast-forward. At the target, Next returns to ordinary inspection. A different scenario or variant is rejected before setup. A missing target or duplicate checkpoint fails the attempt.

### Failure recovery

Use a recovery boundary around a single action or assertion only when the next instruction is safe after manual repair.

    await stop.recover(
      { id: 'publish', title: 'Publish draft', next: 'Verify publication' },
      () => publishButton.click()
    )
    await verifyPublication()

A throw inside that action opens a `recovery` stop. Next resumes after the action once. Review still rejects with the original failure after the callback finishes. An uncaught scenario error opens a terminal `failure` stop without Next. Neither sends exception text to the viewer. Keep control calls outside recovery actions.

Both stops allow Skip test and End run. Use the review option `onDecision(choice)` to record `skip` or `end` after selected captures. Let review reject and finish teardown. The host owns scheduling the next independent scenario on skip and stopping further scheduling on end. Keep failures in the suite result and disable automatic retries for destructive actions.

### Comparing previous findings

Pass a structured `previous` option to `review` for one fresh attempt. The host supplies selected findings directly. Watchpoint does not parse Markdown. Use the canonical absolute path of the original private report directory, containing `review.md` and the selected owner-only PNGs. Keep this directory in place for follow-up links. Use a new output directory.

    previous: {
      directory: await fs.realpath(previousOutput),
      scenario: 'publish', variant: 'draft',
      findings: [
        { id: 'draft', note: 'Badge missing', screenshots: ['draft-reader.png'], fix: 'Restored badge' },
        { id: 'loop', occurrence: 2, note: 'Too small' }
      ]
    }

The review panel shows prior evidence at matching stops in live execution order. Let the reviewer choose **Still broken** before advancing to link a follow-up. Required work and failures still interrupt playback. Next seeks the next finding and resumes normal inspection after the last.

## Platform support

The [gallery](packages/playwright/gallery.cjs) displays live frames from the selected browser in a separate Chromium viewer. See [verified behavior and limits](docs/live-verification.md) for the tested Mac setup, including single-touch emulation and JavaScript pause. Full page lifecycle freezing remains unverified. Windows and Linux have not been validated.

## Developer checks

See [live browser verification](docs/live-verification.md) for the cross-browser matrix and the [migration check](docs/live-migration.md) for existing fixtures and handoffs.

From the checkout root, run `node --test checks/*.test.cjs` for the browser-free suite.

<details>
<summary>Earlier Watchpoint walkthrough</summary>

![Watchpoint reviewing Bag of Mapping, with arrows pointing to the review plan, one or more live browser sessions, screenshot option, verified assertion, feedback field and playback controls](docs/images/watchpoint-review.png)

This example shows the original Mac prototype. Current reviews use the gallery shown above.
</details>

## Stage a private kit

From the checkout, create a private kit. In another disposable project with matching Playwright packages and Chromium installed, install the adapter and run the example.

```sh
export WATCHPOINT="$(mktemp -d)/kit"
./stage.sh "$WATCHPOINT"
cd /absolute/path/to/disposable/project
npm install --offline --ignore-scripts --no-audit --no-fund "$WATCHPOINT/adapter.tgz"
node "$WATCHPOINT/cli.cjs" --headless -- node "$WATCHPOINT/examples/sessions.cjs"
node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/sessions.cjs"
```

Keep the kit together. Use the source checkout for developer checks.

## License

Watchpoint source is available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses.
