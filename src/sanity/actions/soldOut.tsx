import { useState } from "react";
import { useToast } from "@sanity/ui/toast";
import { useClient, type DocumentActionComponent } from "sanity";
import { apiVersion } from "../api";
import { patchPublishedOffer } from "./patchOffer";

/** «Εξαντλήθηκε» / «Ξανά διαθέσιμο»: takes a published offer off the site, or brings it back. */
export const soldOutAction: DocumentActionComponent = (props) => {
  const client = useClient({ apiVersion });
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const soldOut = props.published?.soldOut === true;

  async function run() {
    setConfirming(false);
    setBusy(true);
    try {
      await patchPublishedOffer(
        client,
        props.id,
        Boolean(props.draft),
        soldOut ? { unset: ["soldOut"] } : { set: { soldOut: true } },
      );
      toast.push({
        status: "success",
        title: soldOut
          ? "Η προσφορά θα ξαναφανεί στο site σε λίγα λεπτά, αν δεν έχει λήξει."
          : "Η προσφορά θα φύγει από το site σε λίγα λεπτά.",
      });
    } catch (error) {
      toast.push({ status: "error", title: "Δεν έγινε η αλλαγή.", description: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return {
    label: busy ? "Αποθηκεύεται…" : soldOut ? "Ξανά διαθέσιμο" : "Εξαντλήθηκε",
    title: props.published ? undefined : "Η προσφορά δεν είναι δημοσιευμένη.",
    disabled: busy || !props.published,
    onHandle: () => setConfirming(true),
    dialog: confirming
      ? {
          type: "confirm",
          message: soldOut
            ? "Να ξαναφανεί η προσφορά στο site;"
            : "Να φύγει η προσφορά από το site; Μένει στο Studio και την επαναφέρετε όποτε θέλετε.",
          confirmButtonText: soldOut ? "Ξανά διαθέσιμο" : "Εξαντλήθηκε",
          cancelButtonText: "Άκυρο",
          onConfirm: () => void run(),
          onCancel: () => setConfirming(false),
        }
      : null,
  };
};

soldOutAction.displayName = "SoldOutAction";
