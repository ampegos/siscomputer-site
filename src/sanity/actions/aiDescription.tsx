import { useState } from "react";
import { useClient, type DocumentActionComponent } from "sanity";
import { apiVersion } from "../api";
import { greekSlug } from "../slug";

/** Server function that asks DeepSeek: functions/api/offer-description.ts */
const ENDPOINT = "/api/offer-description";

type Result = { summary: string; body: unknown[]; usedSource: boolean };

const systemFields = ["_rev", "_createdAt", "_updatedAt"];

/**
 * «Γράψε περιγραφή με AI»: fills the offer's short and full description in its
 * draft. Nothing is published; the editor checks the text and presses Publish.
 */
export const aiDescriptionAction: DocumentActionComponent = (props) => {
  const client = useClient({ apiVersion });
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"confirm" | { message: string } | null>(null);

  const current = (props.draft ?? props.published) as Record<string, unknown> | null;
  const title = typeof current?.title === "string" ? current.title.trim() : "";
  const hasText =
    (typeof current?.description === "string" && current.description.trim() !== "") ||
    (Array.isArray(current?.body) && current.body.length > 0);

  async function run() {
    setDialog(null);
    setBusy(true);
    const draftId = `drafts.${props.id}`;
    const nonce = crypto.randomUUID() + crypto.randomUUID();
    try {
      const base = Object.fromEntries(
        Object.entries(current ?? {}).filter(([name]) => !systemFields.includes(name)),
      );
      await client
        .transaction()
        .createIfNotExists({ ...base, _id: draftId, _type: props.type })
        .patch(draftId, (patch) => patch.set({ aiRequest: { nonce, at: new Date().toISOString() } }))
        .commit();

      const started = Date.now();
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: props.id, nonce }),
      });
      // The reply is streamed: spaces while DeepSeek writes, then the JSON.
      const text = await response.text().catch(() => "");
      let data: (Result & { error?: string }) | null = null;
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

      const slug = current?.slug as { current?: string } | undefined;
      await client
        .patch(draftId)
        .set({
          description: data.summary,
          body: data.body,
          ...(slug?.current ? {} : { slug: { _type: "slug", current: greekSlug(title) } }),
        })
        .unset(["aiRequest"])
        .commit();

      setDialog({
        message: data.usedSource
          ? "Η περιγραφή γράφτηκε από τη σελίδα του κατασκευαστή. Ελέγξτε την και πατήστε Publish."
          : "Η περιγραφή γράφτηκε. Δεν δόθηκε σελίδα κατασκευαστή, οπότε ελέγξτε προσεκτικά τα χαρακτηριστικά πριν το Publish.",
      });
    } catch (error) {
      await client.patch(draftId).unset(["aiRequest"]).commit().catch(() => undefined);
      setDialog({ message: `Δεν γράφτηκε περιγραφή: ${(error as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  return {
    label: busy ? "Γράφεται περιγραφή…" : "Γράψε περιγραφή με AI",
    title: title ? undefined : "Συμπληρώστε πρώτα το «Προϊόν ή υπηρεσία».",
    disabled: busy || !title,
    onHandle: () => (hasText ? setDialog("confirm") : void run()),
    dialog:
      dialog === "confirm"
        ? {
            type: "confirm",
            message: "Η σύντομη και η πλήρης περιγραφή θα αντικατασταθούν από νέο κείμενο. Συνέχεια;",
            confirmButtonText: "Γράψε νέα περιγραφή",
            cancelButtonText: "Άκυρο",
            onConfirm: () => void run(),
            onCancel: () => setDialog(null),
          }
        : dialog
          ? { type: "popover", content: dialog.message, onClose: () => setDialog(null) }
          : null,
  };
};

aiDescriptionAction.displayName = "AiDescriptionAction";
