import type { SanityClient } from "sanity";

/**
 * Changes a few fields of a published offer at once, and of its draft when
 * there is one. Publishing the draft instead would also publish whatever else
 * the editor has left half-finished in it.
 */
export async function patchPublishedOffer(
  client: SanityClient,
  id: string,
  hasDraft: boolean,
  change: { set?: Record<string, unknown>; unset?: string[] },
): Promise<void> {
  const ids = hasDraft ? [id, `drafts.${id}`] : [id];
  const transaction = client.transaction();
  for (const documentId of ids) {
    transaction.patch(documentId, (patch) => {
      const withSet = change.set ? patch.set(change.set) : patch;
      return change.unset ? withSet.unset(change.unset) : withSet;
    });
  }
  await transaction.commit();
}
