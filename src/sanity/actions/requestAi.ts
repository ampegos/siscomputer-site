import type { SanityClient } from "sanity";

const systemFields = ["_rev", "_createdAt", "_updatedAt"];

type Target = { id: string; type: string; current: Record<string, unknown> | null };

/**
 * Asks one of the AI functions (functions/api/) about a document. They answer
 * only if the one-time code sent to them is also in the document's draft, which
 * only a signed-in editor can write (server/aiRequest.ts). The caller saves
 * the answer; the code is removed here whatever happens.
 */
export async function requestAi<T extends object>(
  client: SanityClient,
  endpoint: string,
  { id, type, current }: Target,
): Promise<T> {
  const draftId = `drafts.${id}`;
  const nonce = crypto.randomUUID() + crypto.randomUUID();
  try {
    const base = Object.fromEntries(Object.entries(current ?? {}).filter(([name]) => !systemFields.includes(name)));
    await client
      .transaction()
      .createIfNotExists({ ...base, _id: draftId, _type: type })
      .patch(draftId, (patch) => patch.set({ aiRequest: { nonce, at: new Date().toISOString() } }))
      .commit();

    const started = Date.now();
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, nonce }),
    });
    // The reply is streamed: spaces while DeepSeek writes, then the JSON.
    const text = await response.text().catch(() => "");
    let data: (T & { error?: string }) | null = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (!data || data.error) {
      const seconds = Math.round((Date.now() - started) / 1000);
      const detail = text.trim().replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 160);
      throw new Error(
        data?.error ||
          `Σφάλμα ${response.status} μετά από ${seconds} δευτ.${detail ? ` (${detail})` : ""}. Αν έχετε VPN, δοκιμάστε χωρίς.`,
      );
    }
    return data;
  } finally {
    await client.patch(draftId).unset(["aiRequest"]).commit().catch(() => undefined);
  }
}
