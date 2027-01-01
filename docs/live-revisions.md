# Browser changes and tracked review

Watchpoint compares the live browser configuration with the last approval when
`review()` starts. A mismatch brings back the plan (when declared) and stops
at checkpoints again. Choose **Approve** to accept the change after a successful
run. **Later** keeps the scenario in review. Approvals from the old Mac app require
a fresh gallery review. Switching between managed, supplied and attached browsers also
triggers review.

The selected browser is part of the approval. Use separate keys such as
`publish.draft.firefox` and `publish.draft.webkit` to retain each approval.
Reusing a key for a different browser triggers another review and approval
replaces the previous record. Existing Chromium approvals retain their identity.

For managed roles, Watchpoint compares the declared device preset fields
(viewport, screen, scale, mobile mode, touch, user agent and default browser
type), locale, time zone, color scheme, contrast, reduced motion, forced colors,
offline mode, permissions, download policy, CSP bypass, HTTPS error handling,
JavaScript, service workers, strict selectors and visible-only locator settings.
Use plain options with nonsecret values for these fields.

## When to set browserRevision

Tracked live review requires a nonempty `browserRevision` when you supply a
browser, use `attach: true`, or declare options outside the list above. Examples
include storage state, HTTP credentials, extra headers, proxy settings, base URLs
and geolocation. Watchpoint leaves these values out of the approval comparison,
including their hashes.

```js
await review({
  ...options,
  live: true,
  roles: ['Reader'],
  contextOptions: { Reader: { storageState: process.env.READER_STATE } },
  browserRevision: 'reader-permissions-v2',
}, journey)
```

Use a nonsecret version label. Bump it when the account's privileges or other
behavior changes. Rotating a token alone can keep the same label. Never put a
credential, raw session data or a digest of either in the label.

Also set and update the label for changes made after review starts, such as
creating extra contexts, changing routes or clocks, or loading a different
fixture. Watchpoint cannot infer those changes before playback. A pre-run
status check only sees the saved approval and tracked files. The live
configuration comparison happens inside the run.
