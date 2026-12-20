import { useState } from "react";
import { useClient, type DocumentActionComponent } from "sanity";
import { apiVersion } from "../api";
import { requestAi } from "./requestAi";

/** Server function that asks DeepSeek: functions/api/describe.ts */
const ENDPOINT = "/api/describe";

type Result = {
  alt: string | null;
  imageRef: string | null;
  excerpt: string | null;
  relatedService: string | null;
  photoFailed: boolean;
  textFailed: boolean;
};

type Image = { alt?: string; asset?: { _ref?: string } };

const isBlank = (value: unknown) => typeof value !== "string" || !value.trim();

/**
 * «Συμπλήρωσε με AI» (articles) and «Περιγραφή φωτογραφίας με AI» (offers):
 * fills only the empty fields of the draft. Nothing is published.
 */
export const describeAction: DocumentActionComponent = (props) => {
  const client = useClient({ apiVersion });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const isPost = props.type === "post";
  const imageField = isPost ? "mainImage" : "image";
  const current = (props.draft ?? props.published) as Record<string, unknown> | null;
  const image = current?.[imageField] as Image | undefined;
  const missingAlt = Boolean(image?.asset?._ref) && isBlank(image?.alt);
  const hasText = Array.isArray(current?.body) && current.body.length > 0;
  const missingText = isPost && hasText && (isBlank(current?.excerpt) || isBlank(current?.relatedService));

  async function run() {
    setMessage(null);
    setBusy(true);
    try {
      const data = await requestAi<Result>(client, ENDPOINT, { id: props.id, type: props.type, current });

      // Read again: the editor may have written something in the meantime.
      const draftId = `drafts.${props.id}`;
      const draft = await client.getDocument<Record<string, unknown>>(draftId);
      const photo = draft?.[imageField] as Image | undefined;
      const set: Record<string, string> = {};
      const filled: string[] = [];
      if (data.alt && photo?.asset?._ref === data.imageRef && isBlank(photo?.alt)) {
        set[`${imageField}.alt`] = data.alt;
        filled.push("περιγραφή φωτογραφίας");
      }
      if (data.excerpt && isBlank(draft?.excerpt)) {
        set.excerpt = data.excerpt;
        filled.push("σύντομη περιγραφή");
      }
      if (data.relatedService && isBlank(draft?.relatedService)) {
        set.relatedService = data.relatedService;
        filled.push("σχετική υπηρεσία");
      }
      if (filled.length > 0) await client.patch(draftId).set(set).commit();

      setMessage(
        [
          filled.length > 0
            ? `Συμπληρώθηκαν: ${filled.join(", ")}. Ελέγξτε τα και πατήστε Publish.`
            : "Δεν συμπληρώθηκε κάτι.",
          data.photoFailed ? "Η φωτογραφία δεν διαβάστηκε: γράψτε την περιγραφή της ή δοκιμάστε ξανά." : "",
          data.textFailed ? "Το κείμενο δεν διαβάστηκε: δοκιμάστε ξανά." : "",
          isPost && hasText && !data.textFailed && !data.relatedService && isBlank(draft?.relatedService)
            ? "Δεν βρέθηκε υπηρεσία που να ταιριάζει."
            : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    } catch (error) {
      setMessage(`Δεν συμπληρώθηκε κάτι: ${(error as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  const nothingMissing = !missingAlt && !missingText;
  return {
    label: busy ? "Γράφεται…" : isPost ? "Συμπλήρωσε με AI" : "Περιγραφή φωτογραφίας με AI",
    title: nothingMissing
      ? isPost
        ? "Δεν λείπει κάτι, ή το άρθρο δεν έχει ακόμα κείμενο ή εικόνα."
        : "Η φωτογραφία λείπει ή έχει ήδη περιγραφή."
      : undefined,
    disabled: busy || nothingMissing,
    onHandle: () => void run(),
    dialog: message ? { type: "popover", content: message, onClose: () => setMessage(null) } : null,
  };
};

describeAction.displayName = "DescribeAction";
