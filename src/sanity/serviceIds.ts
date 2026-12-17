const prefix = "service-";

/** The Sanity document of a service of src/data/site.ts. No dots: those ids are private. */
export function serviceDocumentId(id: string): string {
  return prefix + id;
}

export function serviceIdOf(documentId: string): string {
  return documentId.startsWith(prefix) ? documentId.slice(prefix.length) : documentId;
}
