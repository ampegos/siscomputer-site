/** Sanity HTTP API for the Pages Functions, with a server token. */

export const projectId = "zrrlaow7";
export const dataset = "production";
export const apiVersion = "2026-03-01";

export async function sanityQuery<T>(
  token: string,
  query: string,
  params: Record<string, string>,
  perspective: "raw" | "published" = "raw",
): Promise<T> {
  const search = new URLSearchParams({ query, perspective });
  for (const [name, value] of Object.entries(params)) search.set(`$${name}`, JSON.stringify(value));
  const response = await fetch(
    `https://${projectId}.api.sanity.io/v${apiVersion}/data/query/${dataset}?${search}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  if (!response.ok) throw new Error(`Sanity query failed ${response.status}`);
  return ((await response.json()) as { result: T }).result;
}

export async function sanityMutate(token: string, mutations: unknown[]): Promise<void> {
  const response = await fetch(
    `https://${projectId}.api.sanity.io/v${apiVersion}/data/mutate/${dataset}?returnIds=false&visibility=async`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ mutations }),
    },
  );
  if (!response.ok) throw new Error(`Sanity mutation failed ${response.status}`);
}
