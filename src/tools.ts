import { tool } from "ai";
import { z } from "zod";
import { BlockchainIQClient } from "./client.js";

/** Vercel AI SDK tools. Pass a client to customize maxUsd or transport in tests. */
export function createBlockchainIQTools(client = new BlockchainIQClient()) {
  return {
    blockchain_iq_brief: tool({
      description: "BTC/ETH/SOL/XRP market brief with 48-hour events and risk flags. Costs $0.01 USDC on Base only after a 402 quote.",
      inputSchema: z.object({}),
      execute: async () => client.brief(),
    }),
    blockchain_iq_event_risk: tool({
      description: "Scheduled market-moving events for the next 1–90 days. Costs $0.05 USDC on Base only after a 402 quote.",
      inputSchema: z.object({ days: z.number().int().min(1).max(90).default(7) }),
      execute: async ({ days }) => client.eventRisk(days),
    }),
    blockchain_iq_catalog: tool({
      description: "Free Blockchain IQ x402 resource catalog. No key or payment is needed.",
      inputSchema: z.object({}),
      execute: async () => client.catalog(),
    }),
  };
}

export const blockchainIQTools = createBlockchainIQTools();
