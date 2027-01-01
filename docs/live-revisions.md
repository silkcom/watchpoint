# When a test needs another review

Keep the same review directory and key for a test variant. A new key starts a new approval history. Reuse an existing key across builds. Choose separate keys for browsers only when you want independent reviews.

| What happened | What Watchpoint does |
| --- | --- |
| The app changed, a helper was refactored or a neighboring test was edited | Keeps the approval |
| Browser, device, login state, network or display settings changed | Keeps the approval |
| A test step was added, removed, reordered or revised | Requests review during the next tracked walkthrough |
| A tracked test failed | Stops automatic approval for that key until the reviewer approves a clean run |
| The reviewer closed the viewer or canceled the command | Keeps the previous approval unless a test already failed |
| The reviewer chose Later or requested fixes | Leaves the decision pending |

## Describe the test

Use one stable scenario and variant per key. Pass the complete ordered outline to `review()`. Watchpoint compares each step’s ID, occurrence and revision. When the outline omits a revision, it compares the title and Given, When and Then text with whitespace normalized. At runtime each checkpoint uses its ID, occurrence and revision, defaulting to its title.

```js
const step = {
  id: 'draft-hidden',
  title: 'Reader cannot open a draft',
  then: 'The reader sees Unpublished',
  revision: 'draft-visibility-v2',
}
await review({ ...options, outline: [step] }, async ({ reader }, stop) => {
  await expect(reader.getByRole('status')).toHaveText('Unpublished')
  await stop({ ...step, next: 'Publish the draft' })
})
```

Change the revision when the test’s actions or assertions change, including logic inside helpers. Watchpoint cannot infer a new assertion from a code edit alone. Keep application versions, timestamps, browser settings and credentials out of revisions. If the device itself is the subject of a test, include that expectation in the test plan. Older `browserRevision` options are ignored.

## Verify a fix

Use a tracked command for one exact variant with retries disabled. A tracked headless run sees the command exit status, so a nonzero exit counts as a failure even if setup caused it. Run builds and unrelated checks separately. A passing headless run cannot reinstate an approval. Run the same key in tracked review and let the reviewer decide.

The status command shows the last saved decision. It cannot evaluate a new plan until the adapter runs. Source files still help detect edits during an active review and signal when deferred fixes are ready. They do not invalidate existing approvals.
