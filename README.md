# Blockchain IQ tools for Vercel AI SDK

Three [Vercel AI SDK](https://ai-sdk.dev) tools for the Blockchain IQ x402 API:

| Tool | Cost | Purpose |
| --- | --- | --- |
| `blockchain_iq_brief` | $0.01 | Market brief: BTC/ETH/SOL/XRP, 48-hour events, risk flags |
| `blockchain_iq_event_risk` | $0.05 | Scheduled market-moving events for 1–90 days |
| `blockchain_iq_catalog` | free | Complete API catalog |

Paid calls begin with an ordinary GET. The payment client is created only if
the server returns HTTP 402 and its quoted USDC amount is within `maxUsd`
(default: `$0.60` per call). A 404 or any other pre-payment error never enters
the payment path. Successful paid calls include the decoded `PAYMENT-RESPONSE`
settlement proof.

## Install from a clean clone

Requires Node.js 20 or newer.

```bash
git clone <your-repository-url> blockchainiq-vercel-ai-sdk
cd blockchainiq-vercel-ai-sdk
npm ci
npm test
npm run build
```

Try the free endpoint (no key, no payment):

```bash
npm run smoke:catalog
```

## Make one paid call

Use a Base wallet that holds enough USDC, and set its key only in the shell or
your secret manager. `AGENT_PRIVATE_KEY` must be an `0x`-prefixed 64-hex private
key. Do not put it in a source file, test fixture, README, commit, or `.env`
file that could be committed.

```bash
export AGENT_PRIVATE_KEY='<your 0x-prefixed 64-hex Base wallet private key>'
```

Then run this one-call script. It may spend **$0.01 USDC** if the service
quotes that amount, so run it deliberately:

```bash
node --input-type=module -e "import('./dist/index.js').then(async ({ BlockchainIQClient }) => console.log(await new BlockchainIQClient().brief()))"
```

`eventRisk(7)` similarly makes one paid call (normally $0.05). To lower the
limit, construct the client yourself; offers above the cap are refused before
any payment-enabled fetch is created:

```ts
import { createBlockchainIQTools, BlockchainIQClient } from "blockchainiq-vercel-ai-sdk";

const client = new BlockchainIQClient({ maxUsd: 0.05 });
const tools = createBlockchainIQTools(client);
```

## Use with Vercel AI SDK

```ts
import { generateText } from "ai";
import { blockchainIQTools } from "blockchainiq-vercel-ai-sdk";

const result = await generateText({
  model: "your-provider/your-model",
  tools: blockchainIQTools,
  prompt: "Use the free catalog to list available Blockchain IQ resources.",
});
console.log(result.text);
```

The exported `BlockchainIQClient` is also useful outside an agent loop:

```ts
import { BlockchainIQClient } from "blockchainiq-vercel-ai-sdk";

const result = await new BlockchainIQClient().brief();
// { data: ..., payment: { payer, network, txHash, ... } }
```

## Security and payment behavior

- The package reads a key only from `AGENT_PRIVATE_KEY` (or an explicitly
  supplied `privateKey` constructor option); it never reads wallet files.
- It uses `@x402/fetch` plus `viem` for the EIP-3009 authorization, matching
  the original helper's payment mechanism.
- `maxUsd` defaults to `$0.60` and applies to every payment-enabled request.
- A missing/invalid key, malformed 402 offer, over-limit offer, 404, or other
  error produces an exception; none causes this client to start a payment.

## Local verification

```bash
npm test
npm run build
```

The test suite is fully local and uses no key or paid endpoint. It covers
base64url 402 parsing, maximum-price refusal before payment construction,
non-402 error handling, and settlement-header decoding.
