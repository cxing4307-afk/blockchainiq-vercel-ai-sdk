# Tonight polish — 2026-12-02

## Changes

- Added a concise two-minute README quickstart with commands for the free
  catalog, paid brief, and paid event-risk tools.
- Documented the request flow: plain fetch first, HTTP-402-only payment path,
  and the unchanged `$0.60` default `maxUsd` cap.
- Linked the existing settlement record at
  [`proof/proof-of-payment.json`](proof/proof-of-payment.json); the proof file
  itself was not changed.
- Expanded local client tests for malformed `PAYMENT-REQUIRED` headers, cap
  equality, 404/500 non-payment errors, and failed `PAYMENT-RESPONSE` decoding.

## Verification

```text
npm test      PASS — 1 test file, 8 tests passed
npm run build PASS — TypeScript compilation passed
```

Both commands were run without service/API calls. The test transport is fully
stubbed, so no key, wallet, proof, or paid endpoint is used.

`npm ci --offline` was also attempted because the lockfile was unchanged. It
could not finish: this environment's read-only npm cache lacks the `ws` package
needed by the lockfile. To keep verification offline, the passing test/build
run used temporary local dependency links from already-installed workspace
copies; those links were removed afterward. No dependency or lockfile changed.

## Judge runbook

```bash
npm ci
npm test
npm run build
npm run smoke:catalog
```

`smoke:catalog` makes an ordinary free network request. The README separately
lists explicit commands for `brief()` and `eventRisk(7)`; run those only with a
deliberately supplied funded Base key, because they can pay after a valid 402
quote within the configured cap.

## Limits

- No live, paid, or other network calls were made during this polish.
- Wallets, keys, proof data, dependency versions, and payment semantics were
  not changed.
- The default `maxUsd` remains `$0.60` per call.
