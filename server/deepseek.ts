/** DeepSeek chat calls that must answer with one JSON object. */

export type DeepSeekEnv = { DEEPSEEK_API_KEY?: string; DEEPSEEK_MODEL?: string };

/** What one call used, as DeepSeek reports it. Output includes the thinking. */
export type DeepSeekUsage = {
  prompt_tokens?: number;
  prompt_cache_hit_tokens?: number;
  completion_tokens?: number;
};

/** A user message with a picture; `deepseek-flash` reads pictures. */
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

/**
 * DeepSeek thinks before it answers unless told not to, and the thinking can use
 * up `maxTokens`, leaving the answer empty or cut off (finish_reason "length").
 * Pass thinking "disabled" for short texts; otherwise leave plenty of room.
 */
export async function deepseekJson(
  env: DeepSeekEnv,
  system: string,
  user: string | ContentPart[],
  maxTokens = 6000,
  timeoutMs = 120_000,
  thinking: "enabled" | "disabled" = "enabled",
  onUsage?: (usage: DeepSeekUsage) => void,
): Promise<Record<string, unknown>> {
  // One retry: a reply can come back cut off or wrapped in a code fence.
  let lastError = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const response = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: env.DEEPSEEK_MODEL || "deepseek-flash",
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
        // Greek text uses many tokens; a low limit cuts the JSON in half.
        max_tokens: maxTokens,
        thinking: { type: thinking },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) throw new Error(`σφάλμα ${response.status} ${(await response.text()).slice(0, 200)}`);
    const data = (await response.json()) as {
      choices?: { message?: { content?: string }; finish_reason?: string }[];
      usage?: DeepSeekUsage;
    };
    // Also for an answer that cannot be used: it is charged too.
    if (data.usage) onUsage?.(data.usage);
    const choice = data.choices?.[0];
    const parsed = parseJsonObject(choice?.message?.content ?? "");
    if (parsed) return parsed;
    const content = (choice?.message?.content ?? "").trim();
    lastError = content
      ? `η απάντηση δεν ήταν JSON (finish_reason: ${choice?.finish_reason ?? "?"}, αρχή: ${content.slice(0, 80)})`
      : `κενή απάντηση (finish_reason: ${choice?.finish_reason ?? "?"})`;
  }
  throw new Error(lastError);
}

/** Parses a JSON object, also when it is wrapped in ```json fences or text. */
export function parseJsonObject(content: string): Record<string, unknown> | null {
  const unfenced = content.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const candidates = [unfenced];
  const first = unfenced.indexOf("{");
  const last = unfenced.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(unfenced.slice(first, last + 1));
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    } catch {
      // Try the next candidate.
    }
  }
  return null;
}
