# Watchpoint

Local macOS feasibility prototype. A Blood program hosts named embedded Chromium panes through a native Cocoa and CEF bridge. An external Playwright process drives the same live pages as the reviewer.

## Agent quick start

When someone asks to watch a test, launch **one existing, instrumented journey** in a fresh local environment. Keep the process alive while they inspect the app. Each pane represents an independent session. The reviewer can focus a pane, compare the others, inspect assertions and submit a note or selected screenshots before advancing.

1. Start in the host project's requested worktree. Read its agent instructions and Watchpoint guide. Find the matching test, role names, variant and checkpoints. Prefer a host launcher that provisions its own test data. A plain Playwright command will not gain review stops by running through the CLI.
2. Verify the host uses disposable local state, synthetic credentials, fresh private directories and blocked external traffic. This build runs unsandboxed. Stop if isolation is uncertain. Confirm that the local desktop build exists for a visible run. Use a single worker.
3. Choose a mode below. For a human walkthrough, leave the automation switch unset. Tell the user what to inspect at the first stop and leave the controls to them. A quiet process can be waiting for Next. Check the report and process before restarting.
4. At completion, read the runner result and the private review together. Report what the assertions proved, what the reviewer observed, skipped or recovered steps and any incomplete checks. Treat notes as feedback. Preserve evidence for replay and remove owned transient state.

| Request | Generic CLI options before `--` |
| --- | --- |
| Let me step through | No flags |
| Watch at speed | `--continuous` |
| Stop at a known checkpoint | `--target SCENARIO VARIANT ID [OCCURRENCE]` |
| Run without a window | `--headless` |
| Omit declared human tasks | Add `--automated-only` |

Host wrappers can use different arguments. To test the runner itself, use this local demo from a project with Playwright installed. Set `WATCHPOINT` to the absolute checkout path. The demo uses two in-memory pages and requires no app login.

```sh
unset WP_VERIFY
node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/pair.cjs"
```

The first stop checks that the reader still sees Unpublished. Change the author's draft and advance to compare the published text. See [replay](#revisit-a-review) to revisit a finding. To integrate a new journey, follow [the example](examples/pair.cjs), keep the same assertions in both modes and add stops at visible changes. Declare required human actions explicitly and verify their effects.

### Optional Codex skill

Agents can follow [the Watchpoint skill](skills/watchpoint/SKILL.md) directly. To install for Codex from this checkout on macOS, link the folder once. Keep the checkout in place.

```sh
skills="${CODEX_HOME:-$HOME/.codex}/skills"
mkdir -p "$skills"
if [ ! -e "$skills/watchpoint" ] && [ ! -L "$skills/watchpoint" ]; then
  ln -s "$PWD/skills/watchpoint" "$skills/watchpoint"
fi
```

Try “$watchpoint walk me through the publishing example” or “$watchpoint replay the first note from this review directory” in a session that sees the skill.

## Build the experiment

Tested on Apple silicon with Blood 0.0.28, command line developer tools and the minimal macosarm64 [CEF build](https://cef-builds.spotifycdn.com/) 156.0.35+gee5e2fa. Supply the extracted SDK folder containing include and Release and put Blood on PATH. Build from the repository root.

    CEF_SDK=/absolute/path/to/sdk ./probe/build.sh
    (cd probe && blood check && blood test --engine vm)

Use **trusted, disposable, local test data only**. This development build uses an ad hoc helper, no Chromium sandbox and a loopback debugging endpoint. The native host requires a new empty, owner-only profile directory. Both the main process and helper binaries use the Chromium mock Keychain to avoid accessing personal credentials. The host project owns test authentication, external request blocking, server isolation and removal of the temporary profile after exit.

## First milestone

The CommonJS review helper accepts a Playwright chromium driver, an unused private output path and an unused profile path. Its callback receives a dictionary of live pages keyed by role ID and a stop function. The host must await each stop with a stable unique id, title, checks and next action. A stop sends one JSON line to Blood and waits for the reviewer. Next captures only the checked panes before returning and appends a Markdown entry. A normal run needs no automation flags. WP_VERIFY=1 is reserved for the smoke test that exercises the controls automatically, including resizing, a note and a selected pane screenshot. WP_ZOOM=0.48 fits the desktop fixture used for validation.

To check a freshly launched probe independently, run checks/embedded.cjs from a Playwright project with WP_PORT set to its debugging port. The check requires fresh blank panes and tests input, per-pane cookies and local storage on the same origin, reload and resumption. It navigates both panes. Do not use it against a live review.

This prototype has no release artifacts or supported external API yet.

## Launch a local project

From a trusted project directory with Playwright installed, set WATCHPOINT to the absolute path of this checkout. Build the desktop first. Try the standalone publishing example, editing the author draft at the first stop.

    node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/pair.cjs"

Replace everything after `--` with your project's own command and arguments. The launcher preserves cwd, standard streams, host environment and exit status, adding WP_DESKTOP for the adapter. Supply a command that calls the adapter in a single worker. A command without integration runs normally without a window.

Add `packages/playwright` as a local file dependency and import `review` from `@watchpoint/playwright`. This provisional package is private and takes the project's own chromium object. See [the example](examples/pair.cjs) for the API. Supply fresh output and profile paths and clean up the profile after review. The legacy probe helper defaults to the adjacent build. Run `node --test checks/*.test.cjs` for browser-free checks.

### Local protocol v1

One desktop child hosts one scenario attempt. Role IDs start with a letter and use up to 64 ASCII letters, digits, underscores or hyphens. Display names are distinct single-line labels. Loopback CDP carries browser traffic only. Only the adapter and its child use their private stdin/stdout pipes for control. Host logs stay separate.

Send one UTF-8 JSON line to desktop stdin per checkpoint, at most 65536 bytes including newline. Await the answer before another action. The two lines below show the request and response.

    {"version":1,"type":"checkpoint","run":"r1","scenario":"publish","variant":"draft","attempt":1,"pages":["author","reader"],"sequence":1,"id":"draft","title":"Draft ready","checks":["Reader sees Unpublished"],"next":"Publish"}
    {"version":1,"type":"next","run":"r1","sequence":1,"note":"","selected":[1]}

Use a fresh run UUID, positive attempt, unique checkpoint IDs and contiguous sequences starting at one. Progress uses the same sequence and identity with type `progress`, title, empty checks and empty next. Await `{"version":1,"type":"ack","run":"r1","sequence":1}` before sending another event. Unknown versions and commands fail closed. Ignore duplicate or stale replies by run and sequence. The selected indices request screenshots before resuming. EOF from the adapter ends the desktop session. A disconnect while waiting fails the review. Process status conveys completion or failure.

### Write the walkthrough first

Start with the behavior a person wants to verify. Write a readable walkthrough in the host project before implementing its Playwright steps. For example, a publishing test could read like this.

> **Given** the reader sees an unpublished article.
> **When** the author publishes the draft.
> **Then** the reader sees the author's text without refreshing.

Keep one behavior file per distinct journey in the host project. The same journey can be exercised by multiple fixtures. Pin a reviewed revision for the preconditions and each step in test code. Check these before setup, reporting the affected file, line and step ID if the wording changes. Keep the ID stable across edits so reviewers can return to earlier findings. Review the implementation before accepting a new revision. Bind stable step IDs to Playwright actions and hard assertions. Load the wording from that document so the live activity and report use the same language. Use the same bindings for headless runs. Watchpoint accepts text and never executes instructions from Markdown.

```js
await stop.progress('reader', scenario.given, { record: true })
await stop.progress('author', step.when, { record: true, source: step.ref })
await publishDraft()
await expect(readerArticle).toHaveText(draftText)
await stop({ id: step.id, title: step.title, checks: ['✓ ' + step.then], next: nextTitle })
```

The optional source reference, such as `tests/publish.behavior.md:8`, appears in the saved review. Keep the live wording free of file paths. The host owns revision checks and maps step IDs to real code. The adapter displays what the host reports.

A recorded action says what is being attempted. Show the checked outcome only after verifying it. Keep unverified visual expectations under `lookFor` or use a required handoff. When wording changes, review the corresponding assertion. Matching IDs cannot verify the meaning of prose.

### Show live activity

Send short, concrete updates as the work happens. The desktop appends each message to a scrolling list, then displays the checkpoint title, checks and next action below it. Advancing clears the previous interval and starts with the next action. Continuous playback keeps recent entries visible. The report records the checkpoints. Progress stays transient unless you pass `{ record: true }` for safe walkthrough text. Neither kind counts as an assertion.

```js
await stop.progress('author', 'Opening the draft')
await openDraft()
await stop.progress('reader', 'Checking the public view')
await checkPublicView()
```

Use a role declared for the journey. Await each update in order. Keep secrets, personal data, typed values and raw selectors out of messages. Write activity for steps that take time or change the screen. Avoid artificial sleeps. If a headless helper substitutes a plain no-op for stop, use `await stop.progress?.(...)` as in the example.

To check the Cocoa log after downloading the build prerequisites, run from the root with CEF_SDK set.

```sh
(
  set -e
  check=$(mktemp -d)
  trap 'rm -f "$check/activity"; rmdir "$check"' EXIT
  clang -mmacosx-version-min=15.0 -I"$CEF_SDK" -F"$CEF_SDK/Release" -framework 'Chromium Embedded Framework' -framework Cocoa checks/activity.m -o "$check/activity"
  DYLD_FRAMEWORK_PATH="$CEF_SDK/Release" "$check/activity"
)
```

### Recording assertions

Supply the host's hard Playwright Test `expect` to `review({expect, ...}, callback)`. Within the callback use the role-bound function for standard assertions.

    await stop.progress('reader', 'Checking draft visibility')
    const expect = stop.forRole('reader')
    expect(draftVisible, 'Draft visible to reader').toBe(false)
    await stop({ id: 'private-draft', title: 'Draft stays private', lookFor: 'A draft excerpt in the reader view', next: 'Publish' })

Equivalently use `stop.expect('reader', draftVisible, 'Draft visible to reader').toBe(false)`. Await asynchronous matchers. The next stop collects outcomes including throws, and remaining checks trigger a reserved `watchpoint.final` stop before teardown. Supply one-based scenario attempt and explicitly report skipped checks with `stop.skipped(role, description)`. Independent expect imports, soft assertions and internal polling retries are outside this adapter's coverage.

Supported comparisons display only numeric, boolean and null inputs. Strings, objects and locator observations remain unavailable. Unknown matchers report the call outcome without values. Use only non-sensitive data in comparisons and authored descriptions. Run adapter tests from a project with @playwright/test installed to include real matcher coverage.

### Additional sessions

Supply one or more distinct IDs in `roles`. With no roles supplied, a single `Browser` opens. Each entry may be a plain ID or an object with a separate display name.

    roles: ['Author', { id: 'reviewer', name: 'Alex (Reviewer)' }, 'Publisher']

The gallery tiles all live sessions. Use **Focus** on any tile to enlarge it alongside a scrollable strip of the others. Choose another tile to switch focus, or **Gallery** to restore the grid. Screenshot checkboxes follow page identity across switches and navigation. Closed pages remain labeled and unavailable for capture. Popups are blocked with a title-bar notice. Use a declared role for each independent session.

The adapter sends the ordered display names in `WP_ROLES`, separated by newlines. Initial URL fragments are `role0`, `role1` and so on. Next returns zero-based screenshot indices in `selected`. Run the six-role check from a Playwright project with `WP_VERIFY=1 node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/checks/roles.cjs"`.

### Execution modes

Next runs one authored interval. Continue shows optional checkpoints without waiting. Pause at next returns to inspection at a checkpoint. Set `required: true` on a stop to force inspection. Recorded FAIL checks always stop. Add `--continuous` before the launcher separator to start at full speed, or `--headless` to invoke the project's ordinary unattended command without WP_DESKTOP. The host owns worker count and timeouts.

Continue sends the same decision as Next with type `continue`. During continuous execution an optional checkpoint has type `running`. The desktop replies with a progress-style ack unless the reviewer requested a pause, in which case it awaits a decision.

### Human work

Declare `humanRequired: true` on review options and keep scenario setup inside the callback. With `--automated-only` before the launcher separator, review prints an exclusion and returns `{ excluded: true }` before opening the desktop or invoking setup. Map that result to a skip in the host runner. Without a desktop, declared human work otherwise throws as unverified. Undeclared handoffs throw.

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

A throw inside that action opens a `recovery` stop. Next resumes after the action once. Review still rejects with the original failure after the callback finishes. An uncaught scenario error opens a terminal `failure` stop without Next. Neither sends exception text to the desktop. Keep control calls outside recovery actions.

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

The floating panel shows prior evidence at matching stops in live execution order. Check **Still broken** before advancing to link a follow-up. Required work and failures still interrupt playback. Next seeks the next finding and resumes normal inspection after the last. Each optional protocol `previous` object carries the note, optional fix and screenshot basenames. The desktop resolves images within `WP_PRIOR` and returns a `broken` boolean with each decision.

## Try the independent example

From the checkout root, run `node --test checks/example.test.cjs` with Node.js 22 or newer. The page and desktop simulators exercise publishing and the human handoff without a browser, server or npm dependencies.

For the live demo, follow [Build the experiment](#build-the-experiment) first. Start from the checkout root and install Playwright in a separate temporary directory.

    export WATCHPOINT="$PWD"
    cd "$(mktemp -d)"
    npm init -y
    npm install playwright
    node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/pair.cjs"

At Draft, press Next. At Published, enter `Reader needs a title`, select the reader screenshot and press Next. Open `review.md` in the printed evidence directory. Keep that directory private. To repeat with a required human edit, run the same command with `--human` after `pair.cjs`. At the handoff, replace the author text with `Second edition` and click Finished. The example asserts the exact text before copying it to the reader.

To revisit the submitted finding, set `EVIDENCE` to the first run’s printed directory containing `replay.json`. The example also accepts the older hand-written findings array as a file.

    node "$WATCHPOINT/cli.cjs" -- node "$WATCHPOINT/examples/pair.cjs" --previous "$EVIDENCE"

Compare the new reader with the earlier screenshot. Check Still broken and advance to see a link in the new report. Remove the temporary directories when finished.

Watchpoint source is available under the [MIT License](LICENSE). Third-party dependencies retain their own licenses.

## Local macOS release check

Use Apple silicon macOS 15 or newer and Node.js 22 or newer. From the checkout, supply the trusted prebuilt app and its matching SDK with root LICENSE.txt and CREDITS.html. Choose an unused absolute directory outside the checkout.

    export KIT="$(mktemp -d)/kit"
    CEF_SDK=/absolute/sdk WATCHPOINT_APP=/absolute/Watchpoint.app ./stage.sh "$KIT"

Keep the entire kit together when copying it to a private directory. The CLI starts the bundled app at its relative path. The CEF notices are in `cef/`. From a clean temporary npm project with Playwright and its Chromium installed, set KIT to the copied directory and run the following.

    npm install --offline --ignore-scripts --no-audit --no-fund "$KIT/adapter.tgz"
    node "$KIT/cli.cjs" -- node "$KIT/examples/pair.cjs"
    node "$KIT/cli.cjs" --headless -- node "$KIT/examples/pair.cjs"

Advance through both stops and inspect the Markdown evidence. Headless uses Playwright Chromium with the mock Keychain and the same assertions. It rejects human work and prior findings. Before distribution, inspect bundle contents, signatures, library paths, licenses and archive entries for unintended files or machine paths. The kit is an ad hoc local development build. Public signing, notarization, registration and publishing are separate steps.

To opt into an already installed Google Chrome for the headless example, append `--chrome` to the example arguments. This selects Playwright’s Chrome channel and retains the mock Keychain. The flag is only accepted in headless mode.

    node "$KIT/cli.cjs" --headless -- node "$KIT/examples/pair.cjs" --chrome

## Revisit a review

After a reviewer submits a note or captures a pane, the adapter saves a private `replay.json` beside `review.md`. Pass that earlier run's absolute, canonical output directory as `previous` to `review`. Use a new output directory and a fresh profile. The adapter reruns setup, stops at matching findings, and keeps mandatory human steps. It checks the scenario, variant and checkpoint occurrence before presenting prior evidence. Each entry may include an optional `fix` string for the reviewer.

Only use trusted local evidence. The file contains reviewer text and the names of successfully saved screenshots. Drafts stay in Markdown. A previous run with no submitted findings has no replay file. A failure that no longer occurs may leave a checkpoint unreachable, which the new report flags for review.
