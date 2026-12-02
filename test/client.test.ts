import { describe, expect, it } from "vitest";
import {
  BlockchainIQClient,
  BlockchainIQError,
  PaymentRequiredError,
  decodePaymentRequired,
} from "../src/client.js";

const offer = {
  accepts: [{ amount: "10000", network: "eip155:8453", asset: "USDC", payTo: "0xpayee" }],
};
const encodedOffer = Buffer.from(JSON.stringify(offer)).toString("base64url");

function response(status: number, body: unknown, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

describe("decodePaymentRequired", () => {
  it("decodes an unpadded base64url PAYMENT-REQUIRED header", () => {
    expect(decodePaymentRequired(encodedOffer)).toEqual(offer);
  });

  it("rejects a malformed PAYMENT-REQUIRED header", () => {
    expect(() => decodePaymentRequired("not-a-payment-offer")).toThrow(BlockchainIQError);
  });
});

describe("BlockchainIQClient paid calls", () => {
  it("refuses an offer over maxUsd before creating a payment fetch", async () => {
    let paymentFactoryCalls = 0;
    const client = new BlockchainIQClient({
      maxUsd: 0.005,
      fetchImpl: async () => response(402, { error: "payment required" }, { "payment-required": encodedOffer }),
      createPaidFetch: () => {
        paymentFactoryCalls += 1;
        return async () => response(200, { data: {} });
      },
    });

    await expect(client.brief()).rejects.toBeInstanceOf(PaymentRequiredError);
    expect(paymentFactoryCalls).toBe(0);
  });

  it("allows an offer exactly equal to maxUsd", async () => {
    let paymentFactoryCalls = 0;
    const client = new BlockchainIQClient({
      maxUsd: 0.01,
      privateKey: "0x" + "1".repeat(64),
      fetchImpl: async () => response(402, { error: "payment required" }, { "payment-required": encodedOffer }),
      createPaidFetch: () => {
        paymentFactoryCalls += 1;
        return async () => response(200, { data: { headline: "ok" } });
      },
    });

    await expect(client.brief()).resolves.toEqual({ data: { headline: "ok" }, payment: null });
    expect(paymentFactoryCalls).toBe(1);
  });

  it.each([404, 500])("does not create a payment fetch when the plain request returns %i", async (status) => {
    let paymentFactoryCalls = 0;
    const client = new BlockchainIQClient({
      fetchImpl: async () => response(status, { error: "request failed" }),
      createPaidFetch: () => {
        paymentFactoryCalls += 1;
        return async () => response(200, { data: {} });
      },
    });

    await expect(client.brief()).rejects.toBeInstanceOf(BlockchainIQError);
    expect(paymentFactoryCalls).toBe(0);
  });

  it("returns decoded settlement proof after a successful paid retry", async () => {
    const payment = { payer: "0xpayer", network: "eip155:8453", txHash: "0xtx" };
    const client = new BlockchainIQClient({
      privateKey: "0x" + "1".repeat(64),
      fetchImpl: async () => response(402, {}, { "payment-required": encodedOffer }),
      createPaidFetch: () => async () => response(200, { data: { headline: "ok" } }, {
        "payment-response": Buffer.from(JSON.stringify(payment)).toString("base64url"),
      }),
      decodePaymentResponse: (header) => JSON.parse(Buffer.from(header, "base64url").toString("utf8")),
    });

    await expect(client.brief()).resolves.toEqual({ data: { headline: "ok" }, payment });
  });

  it("returns decode diagnostics when PAYMENT-RESPONSE cannot be decoded", async () => {
    const client = new BlockchainIQClient({
      privateKey: "0x" + "1".repeat(64),
      fetchImpl: async () => response(402, {}, { "payment-required": encodedOffer }),
      createPaidFetch: () => async () => response(200, { data: { headline: "ok" } }, {
        "payment-response": "malformed-payment-response",
      }),
      decodePaymentResponse: () => { throw new Error("invalid settlement header"); },
    });

    await expect(client.brief()).resolves.toEqual({
      data: { headline: "ok" },
      payment: {
        decodeError: "invalid settlement header",
        raw: "malformed-payment-response",
      },
    });
  });
});
