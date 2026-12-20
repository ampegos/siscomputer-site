/** Adds up what a run used of DeepSeek, and about what it cost. */
import type { DeepSeekUsage } from "../../server/deepseek.ts";

// Dollars per million tokens outside peak hours, from
// api-docs.deepseek.com/quick_start/pricing (December 2026). Peak hours cost double.
const PRICES: Record<string, { cached: number; input: number; output: number }> = {
  "deepseek-flash": { cached: 0.003, input: 0.15, output: 0.6 },
};

/** Monday to Friday, 01:00–04:00 and 06:00–10:00 UTC. Chinese holidays, which are cheaper, are not known here. */
export function isPeak(date: Date): boolean {
  const day = date.getUTCDay();
  const hour = date.getUTCHours();
  return day >= 1 && day <= 5 && ((hour >= 1 && hour < 4) || (hour >= 6 && hour < 10));
}

export function createMeter(model: string) {
  const price = PRICES[model];
  const total = { calls: 0, cached: 0, input: 0, output: 0, dollars: 0 };
  return {
    total,
    add(usage: DeepSeekUsage, at = new Date()) {
      const cached = usage.prompt_cache_hit_tokens ?? 0;
      const input = (usage.prompt_tokens ?? 0) - cached;
      const output = usage.completion_tokens ?? 0;
      total.calls += 1;
      total.cached += cached;
      total.input += input;
      total.output += output;
      if (price) {
        const cost = (cached * price.cached + input * price.input + output * price.output) / 1_000_000;
        total.dollars += cost * (isPeak(at) ? 2 : 1);
      }
    },
    summary(): string {
      const count = (value: number) => value.toLocaleString("en-US");
      return `DeepSeek (${model}): ${total.calls} calls, input ${count(total.input)} + ${count(total.cached)} from cache, output ${count(total.output)} tokens, ${
        price ? `about $${total.dollars.toFixed(3)}` : "cost unknown for this model"
      }`;
    },
  };
}
