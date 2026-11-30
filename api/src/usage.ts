import fs from "fs";
import path from "path";
import { BaseCallbackHandler } from "@langchain/core/callbacks/base";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  calls: number;
  costUsd: number;
  durationMs: number;
  models: Record<string, { in: number; out: number; calls: number }>;
  unpriced: string[];
}
type Price = { in: number; out: number }; // USD per 1M tokens
const PRICES: Record<string, Price> = JSON.parse(
  fs.readFileSync(
    process.env.PRICING_FILE || path.join(__dirname, "..", "pricing.json"),
    "utf8",
  ),
);
export const priceOf = (model: string): Price | undefined =>
  PRICES[model] ?? PRICES[model.split("/")[0] + "/*"];

export class UsageTracker extends BaseCallbackHandler {
  name = "usage_tracker";
  awaitHandlers = true;
  models: Usage["models"] = {};
  private t0 = Date.now();
  handleLLMEnd(out: any) {
    const msg = out.generations?.[0]?.[0]?.message,
      rm = msg?.response_metadata ?? {},
      um = msg?.usage_metadata ?? {},
      tu = out.llmOutput?.tokenUsage ?? {};
    const model =
      rm.model_name ?? rm.model ?? out.llmOutput?.model_name ?? "unknown";
    const m = (this.models[model] ??= { in: 0, out: 0, calls: 0 });
    m.in += um.input_tokens ?? tu.promptTokens ?? 0;
    m.out += um.output_tokens ?? tu.completionTokens ?? 0;
    m.calls++;
  }
  summary(): Usage {
    let i = 0,
      o = 0,
      calls = 0,
      cost = 0;
    const unpriced: string[] = [];
    for (const [model, m] of Object.entries(this.models)) {
      i += m.in;
      o += m.out;
      calls += m.calls;
      const p = priceOf(model);
      if (p) cost += (m.in * p.in + m.out * p.out) / 1e6;
      else unpriced.push(model);
    }
    return {
      inputTokens: i,
      outputTokens: o,
      calls,
      costUsd: Math.round(cost * 1e6) / 1e6,
      durationMs: Date.now() - this.t0,
      models: this.models,
      unpriced,
    };
  }
}
