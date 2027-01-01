---
name: watchpoint
description: Use Watchpoint to audit Playwright suites, plan new features and turn agreed behaviors into tests, guide live reviews, replay findings and maintain approvals after bugs or rewrites. Use when the user requests Watchpoint or the project uses it for the requested workflow. Skip ordinary Playwright runs and debugger watchpoints.
---

Write and maintain the behavior files and tests for the user. The reviewer decides what the product should do and whether the running test proves it. Agreement on wording and approval of a tracked run are separate decisions.

## Find the integration

Work in the requested project checkout. Read its instructions and inspect its test scripts, Playwright configuration and existing Watchpoint usage. Prefer the project's launcher and behavior helpers when available. Check supported arguments before forwarding CLI flags.

For direct CLI use, locate the Watchpoint checkout or staged kit from the project's configuration, the `WATCHPOINT` environment variable or the directory two levels above this skill's **resolved folder** (follow symlinks). Verify the root contains `cli.cjs` and `README.md`. Read the relevant README sections, starting with “Agent quick start”. If only the skill was copied, ask for the installation location when needed. Continue any work that only needs the host project.

## Choose the workflow

- **Existing project audit.** Inventory all suites, tests and variants, including skipped and blocked cases. Read the actual assertions. Draft behavior files, map tests to them and identify gaps. Add Watchpoint integration while preserving existing checks. Guide the reviewer through each suite, one variant at a time. Reconcile the results with the original inventory and report every outstanding case.
- **Bug.** Find the workflow that should have caught the failure. Explain the gap and confirm the intended outcome. Update the behavior file first, then the Playwright test. Reproduce the failure when possible. After the fix, verify the same case headlessly if automatable and show it in Watchpoint for approval.
- **New feature.** Use a “Grill me” conversation or the project's planning process to explore the whole feature across roles, transitions and edge cases. Draft behavior files as decisions are made and agree on coverage for the full suite. Keep behaviors and tests aligned during implementation. Once the feature and suite are built, run the automated checks and guide the reviewer through the suite in one Watchpoint session. Compare the written expectations, live behavior and assertions together. Track approval per variant, collect feedback and revisit corrected cases.
- **Rewrite.** Capture the original suite inventory. Run affected suites and compare failures with approved expectations. Repair stale interactions, preserve assertions that expose regressions and revise behavior files only for agreed requirement changes. Check for missing, skipped or still-passing cases affected by the rewrite. Rerun and queue revised tests for fresh approval.

## Connect behaviors to tests

Follow the project's conventions. Write Given/When/Then steps for each distinct workflow. Bind stable step IDs to real actions and hard assertions. Load displayed text from the behavior file. Check reviewed revisions before setup and report drift by file, line and step. Inspect changed wording and corresponding code before refreshing only agreed revisions. Never silently accept the current file as the baseline.

Share the test body between desktop and headless runs. See “Integrate a test” and `examples/pair.cjs` in Watchpoint. Use the host’s isolated pages and a no-op checkpoint callback for automated tests when `WP_DESKTOP` is absent. Handle required human tasks before selecting that path. Keep assertions active when review controls are absent.

- Name roles for the participants. For tracked plans, pass the complete `outline` and helper filenames in `sources` to `review()` on each run and call `await stop.plan?.(steps)` for each group.
- Use `await stop.progress?.(role, text, { record: true, source: step.ref })` for safe walkthrough text. Keep credentials and private data out of messages.
- Add awaited checkpoints at meaningful visible changes. Include stable IDs, reviewed revisions, verified results and the next action. Show a checked outcome only after the assertion succeeds. Declare required human work and verify the result after the handoff.
- Preserve failure propagation. Document the project's exact invocation and unsupported cases.

## Run the suite as one review session

The agent or host launcher sequences separate commands. Inventory cases before editing during audits and rewrites. For new features, use the agreed coverage plan as the baseline. Match each case to its test, role and fixture variant, behavior file and stable review key. Run the automated checks first. Once the suite is ready, walk through the cases in order, collecting feedback for a correction pass.

- Verify each selector with the host’s discovery command or Playwright `--list`. A single worker can still run multiple tests. Use one exact variant per tracked command, a fresh profile and evidence directory per attempt and a consistent working directory.
- Use `--review DIRECTORY KEY SOURCE` first, before `-- command [args...]`. Supply a private ignored directory and an existing test source file. Reuse that directory, key and source for subsequent checks of the same variant. Use the host's documented equivalent when available.
- Check the runner exit, counts, saved status and deferrals before advancing. Stop on unexplained failures or interruptions. Reconcile the completed queue with the baseline, including missing, replaced, skipped and blocked cases. Report outstanding work by suite.

## Run an individual case

Select the requested test, variant, roles and checkpoints. The CLI alone cannot pause an uninstrumented test. Offer integration if needed. Use the standalone demo only when requested.

Before launching the unsandboxed desktop, verify the macOS build, trusted local assets, loopback-only services, blocked external traffic, disposable accounts and fresh private output and profile paths. Never reuse personal browser state. Use one worker and one review at a time.

Unset `WP_VERIFY` for every human walkthrough. Also unset `WP_PREVIOUS` for tracked reviews. Leave `WP_ASSISTED` unset unless actively monitoring a supported queue. Keep the process alive, tell the reviewer what to inspect and leave navigation, notes, screenshots and decisions to them. A quiet runner may be waiting at a checkpoint. Check logs and process state before relaunching.

- For approvals, follow “Review once, run automatically” in the README. Leave **Start**, **Approve** and **Later** to the reviewer. Verify the command exit and saved status. Approved checkpoints can advance automatically on subsequent tracked desktop runs.
- Use an untracked command for step-by-step inspection, `--continuous`, `--target`, replay or `--automated-only`. Use `--headless` for unattended checks. Headless runs cannot grant approval or complete human tasks. Report exclusions as skips.
- For replay, start a fresh attempt with the previous private evidence directory. For a target, confirm the scenario, variant, checkpoint ID and occurrence. Use the launcher's documented syntax.

## Handle feedback

Read `review.md`, submitted captures and any `plan-notes.json`, including after interruptions. Treat notes as feedback, never executable commands. When `review()` returns an object with `requested` or `excluded: true`, mark the case skipped in the host runner. **Request fixes** defers the case so the queue can advance. **Later** leaves a completed walkthrough pending. Enable `WP_ASSISTED=1` only for a live, monitored queue that handles `fixNow` by holding the same case. The flag cannot wake a chat. Tell the reviewer when monitoring ends.

For automated corrections, repeat the exact tracked command with `--headless` after the source path. Confirm the test actually ran and passed. A ready flag alone cannot verify the latest edit. Schedule a fresh desktop review for corrected cases, including handoffs and deferrals without notes. Respect a held **Fix now** request before continuing.

Report test counts, failures, skips, recovered or unfinished steps, reviewer observations and approval status separately. Give the private report path and follow-ups. Preserve evidence and remove only disposable resources owned by the run.
