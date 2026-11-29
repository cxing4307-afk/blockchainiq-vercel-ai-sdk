# Build notes

## What changed

- Implemented a TypeScript `BlockchainIQClient` and three Vercel AI SDK tools:
  `blockchain_iq_brief`, `blockchain_iq_event_risk`, and
  `blockchain_iq_catalog`.
- Preserved the original x402 payment primitives: `@x402/fetch`,
  `@x402/evm`'s `ExactEvmScheme`, and `viem`'s `privateKeyToAccount`.
- Kept the per-call price cap at `maxUsd = 0.60` by default. The code parses a
  `PAYMENT-REQUIRED` base64url header before payment, refuses offers above the
  cap, and decodes `PAYMENT-RESPONSE` after a successful retry.
- The initial request is always a plain fetch. Only a 402 result can create the
  x402-wrapped fetch; 404s and all other initial errors therefore cannot enter
  the payment path.

## Tests run

On 2026-11-28:

```text
npm test      4 tests passed
npm run build TypeScript compilation passed
```

`npm ci` was also run successfully from the generated lockfile before this
final test/build run, confirming the README's clean-install path.

The tests are local and make no network or paid calls. They cover 402 parsing,
cap enforcement before payment construction, non-402 error handling, and
payment-response decoding.

## Difference from the Python/LangChain version

- There is no Python subprocess boundary. The x402 wrapper is created in the
  TypeScript client after the plain 402 request.
- Tools use Vercel AI SDK's `tool()` and Zod input schemas rather than
  LangChain's `@tool` decorator.
- The public API returns structured results to the AI SDK rather than formatting
  text itself, so the calling model can use the data and payment proof directly.

## Dependency safety check

Before installation, GitHub Advisory Database searches were performed for
`@x402/fetch`, `@x402/evm`, `viem`, and Vercel AI SDK (`ai`). No advisory
applicable to these pinned package use paths was found. Search results for the
AI SDK concerned separate harness/tooling issues, not this library API.

## Live settlement verification

- On 2026-11-28, one documented `$0.01` brief call was run with the funded
  experiment Base wallet and settled successfully. Proof is saved in
  `proof/proof-of-payment.json` (Base, `eip155:8453`, transaction
  `0x10765f92b824ebcf8881a3801e504a9fa5742629f088c6ef1db9f5699cc8ba16`).
- `npm run smoke:catalog` remains the permitted live free endpoint check; it
  requires outbound access when run.
