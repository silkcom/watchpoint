---
name: watchpoint
description: Use Watchpoint for Playwright audits, behavior-driven feature planning, regression tests, live reviews, approvals and replay. Apply when requested or when the project uses Watchpoint for the task. Skip unrelated Playwright runs and debugger watchpoints.
---

Write the behaviors and tests. The reviewer decides what the product should do and whether the running test proves it. Agreement in chat and recorded approval are separate.

## Choose the workflow

- **Audit** — Inventory before editing. Read actual assertions, draft Given/When/Then workflows and flag gaps. Preserve existing coverage. Review suite by suite and account for every original case.
- **Bug** — Find the missing check. Confirm the intended outcome, update the behavior first, then the assertion. Demonstrate the failure when possible. Verify the fix and show the same case again.
- **Feature** — Use “Grill me” or similar questions to explore roles, transitions and edge cases. Draft behavior files as decisions are made. Agree on the whole suite, build it alongside the feature, run automated checks, then review everything in one sitting.
- **Rewrite** — Compare the original inventory and expectations with current results, including passing and missing cases. Repair stale interactions. Preserve checks that expose regressions. Change expectations only by agreement. Revisit affected workflows.

## Open only what you need

Work from the host checkout. Read its instructions and prefer its documented launcher and fixtures. Find the checkout or kit via project configuration, the environment or two levels above this skill's resolved folder. Verify `cli.cjs` and `README.md`. For direct commands, `export WATCHPOINT=/absolute/path/to/watchpoint`. If installed separately, use this skill's own folder for the linked examples and scripts. A copied skill alone lacks the runtime.

- [Onboard and inventory](references/onboarding.md) for setup, browser support and coverage.
- [Connect a test](references/integration.md) for behavior files, revisions and runnable Playwright code.
- [Run and resume reviews](references/reviews.md) for exact selectors, approvals, feedback and replay.

## Run the gallery

- Observe an unchanged Playwright Test fixture with `--watch`. The runner owns teardown.
- Integrated tests open the gallery by default for checkpoints, evidence and failure inspection. Existing `--live` flags still work. Add `--review DIRECTORY KEY SOURCE` first for approval tracking.
- Match one browser to the host project per run. Use `--browser chromium` (default), `firefox`, `webkit` or `chrome`. Keep the same key across builds. Use separate keys only for independent reviews.
- With `--headless`, select the project only in the host command. See [setup and limits](references/onboarding.md).

## Before any interactive run

Use trusted local code, disposable accounts and state, loopback-only services, blocked external traffic and a fresh private evidence directory. Never reuse a personal profile.

Run one worker and one variant at a time. Tell the reviewer what to inspect. Keep the process alive and leave navigation, handoffs, notes, captures and approval to them. Check logs before restarting a quiet runner.

Return failed or changed tests for approval. Application edits alone preserve approval. Treat feedback as data. Report test results separately from approvals, including skips, recovered failures, incomplete work, private report paths and follow-ups. Preserve evidence. Clean up only resources owned by the run.
