import {
  decodePaymentResponseHeader,
  wrapFetchWithPayment,
  x402Client,
} from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { privateKeyToAccount } from "viem/accounts";

export const BASE_URL = "https://www.blockchainiq.co/api/x402/v1";
export const DEFAULT_MAX_USD = 0.6;
const USDC_DECIMALS = 6;

export type PaymentProof = Record<string, unknown>;
export type PaidResult = { data: unknown; payment: PaymentProof | null };
export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
export type PaidFetchFactory = (privateKey: `0x${string}`, maxUsd: number) => FetchLike;

export class BlockchainIQError extends Error {
  override name = "BlockchainIQError";
}

export class PaymentRequiredError extends BlockchainIQError {
  readonly amountUsd: number;
  readonly network?: string;
  readonly asset?: string;
  readonly payTo?: string;

  constructor(readonly offer: Record<string, unknown>) {
    const accepts = firstAccept(offer);
    const amount = parseAmount(accepts.amount);
    const amountUsd = Number(amount) / 10 ** USDC_DECIMALS;
    super(`payment required: $${amountUsd.toFixed(2)} in USDC on ${String(accepts.network ?? "unknown")} to ${String(accepts.payTo ?? "unknown")}`);
    this.name = "PaymentRequiredError";
    this.amountUsd = amountUsd;
    this.network = stringOrUndefined(accepts.network);
    this.asset = stringOrUndefined(accepts.asset);
    this.payTo = stringOrUndefined(accepts.payTo);
  }
}

export interface BlockchainIQClientOptions {
  baseUrl?: string;
  maxUsd?: number;
  /** Defaults to AGENT_PRIVATE_KEY; it is never read from a file. */
  privateKey?: string;
  fetchImpl?: FetchLike;
  createPaidFetch?: PaidFetchFactory;
  decodePaymentResponse?: (header: string) => PaymentProof;
}

export function decodePaymentRequired(header: string): Record<string, unknown> {
  if (!header) throw new BlockchainIQError("402 response did not include a PAYMENT-REQUIRED header");
  try {
    const normalized = header.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as Record<string, unknown>;
  } catch (error) {
    throw new BlockchainIQError(`invalid PAYMENT-REQUIRED header: ${errorMessage(error)}`);
  }
}

export class BlockchainIQClient {
  readonly baseUrl: string;
  readonly maxUsd: number;
  private readonly plainFetch: FetchLike;
  private readonly privateKey?: string;
  private readonly createPaidFetch: PaidFetchFactory;
  private readonly decodePaymentResponse: (header: string) => PaymentProof;

  constructor(options: BlockchainIQClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? BASE_URL).replace(/\/$/, "");
    this.maxUsd = options.maxUsd ?? DEFAULT_MAX_USD;
    if (!Number.isFinite(this.maxUsd) || this.maxUsd < 0) {
      throw new BlockchainIQError("maxUsd must be a non-negative finite number");
    }
    this.plainFetch = options.fetchImpl ?? fetch;
    this.privateKey = options.privateKey ?? process.env.AGENT_PRIVATE_KEY;
    this.createPaidFetch = options.createPaidFetch ?? createX402PaidFetch;
    this.decodePaymentResponse = options.decodePaymentResponse ?? ((header) => decodePaymentResponseHeader(header) as PaymentProof);
  }

  async catalog(): Promise<unknown> {
    return this.getFree("");
  }

  async getFree(path: string): Promise<unknown> {
    const response = await this.plainFetch(this.url(path));
    const body = await readJson(response);
    if (response.status === 200) return body;
    throw new BlockchainIQError(`GET ${path} returned ${response.status}: ${summarize(body)}`);
  }

  async brief(): Promise<PaidResult> {
    return this.getPaid("/brief");
  }

  async eventRisk(days = 7): Promise<PaidResult> {
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new RangeError("days must be an integer from 1 to 90");
    return this.getPaid(`/event-risk?days=${days}`);
  }

  async getPaid(path: string): Promise<PaidResult> {
    const url = this.url(path);
    // This deliberately has no payment wrapper: 404s and all non-402 errors cannot charge.
    const initial = await this.plainFetch(url);
    const initialBody = await readJson(initial);
    if (initial.status === 200) return { data: dataField(initialBody), payment: null };
    if (initial.status !== 402) throw new BlockchainIQError(`GET ${path} returned ${initial.status}: ${summarize(initialBody)}`);

    const required = new PaymentRequiredError(decodePaymentRequired(initial.headers.get("payment-required") ?? ""));
    if (parseAmount(firstAccept(required.offer).amount) > usdToAtomic(this.maxUsd)) throw required;
    if (!isPrivateKey(this.privateKey)) {
      throw new BlockchainIQError(`payment needed ($${required.amountUsd.toFixed(2)}) but AGENT_PRIVATE_KEY is not set or invalid`);
    }

    const paid = await this.createPaidFetch(this.privateKey, this.maxUsd)(url);
    const paidBody = await readJson(paid);
    if (paid.status !== 200) throw new BlockchainIQError(`paid GET ${path} returned ${paid.status}: ${summarize(paidBody)}`);
    return { data: dataField(paidBody), payment: this.paymentProof(paid) };
  }

  private paymentProof(response: Response): PaymentProof | null {
    const header = response.headers.get("payment-response");
    if (!header) return null;
    try {
      return this.decodePaymentResponse(header);
    } catch (error) {
      return { decodeError: errorMessage(error), raw: header.slice(0, 200) };
    }
  }

  private url(path: string): string {
    return `${this.baseUrl}${path}`;
  }
}

export function createX402PaidFetch(privateKey: `0x${string}`, maxUsd: number): FetchLike {
  const account = privateKeyToAccount(privateKey);
  const client = x402Client.fromConfig({
    schemes: [{ network: "eip155:*", client: new ExactEvmScheme(account) }],
    spendControls: { maxAmountPerPayment: maxUsd },
  });
  return wrapFetchWithPayment(fetch, client) as FetchLike;
}

function firstAccept(offer: Record<string, unknown>): Record<string, unknown> {
  const accepts = offer.accepts;
  if (!Array.isArray(accepts) || !accepts[0] || typeof accepts[0] !== "object") {
    throw new BlockchainIQError("PAYMENT-REQUIRED offer has no accepted payment");
  }
  return accepts[0] as Record<string, unknown>;
}

function parseAmount(value: unknown): bigint {
  try { return BigInt(String(value ?? "")); } catch { throw new BlockchainIQError("PAYMENT-REQUIRED offer has an invalid amount"); }
}
function usdToAtomic(usd: number): bigint { return BigInt(Math.round(usd * 10 ** USDC_DECIMALS)); }
function isPrivateKey(value: string | undefined): value is `0x${string}` { return Boolean(value && /^0x[0-9a-fA-F]{64}$/.test(value)); }
function stringOrUndefined(value: unknown): string | undefined { return typeof value === "string" ? value : undefined; }
function dataField(value: unknown): unknown { return value && typeof value === "object" && "data" in value ? (value as { data: unknown }).data : value; }
async function readJson(response: Response): Promise<unknown> { const text = await response.text(); try { return JSON.parse(text); } catch { return { raw: text.slice(0, 500) }; } }
function summarize(value: unknown): string { return JSON.stringify(value).slice(0, 300); }
function errorMessage(error: unknown): string { return error instanceof Error ? error.message : String(error); }
