import { useState } from "react";
import { Button, Card, Flex, Stack, Text, TextInput } from "@sanity/ui";
import { useClient, type DocumentActionComponent } from "sanity";
import { addDays, athensNow, formatDays } from "../../lib/hours";
import { apiVersion } from "../api";
import { patchPublishedOffer } from "./patchOffer";

const QUICK_DAYS = [7, 14, 30];

/** «Ανανέωση»: gives a published offer a new last day and puts it back on the site. */
export const renewOfferAction: DocumentActionComponent = (props) => {
  const client = useClient({ apiVersion });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [until, setUntil] = useState("");
  const [result, setResult] = useState<{ tone: "positive" | "critical"; message: string } | null>(null);

  const today = athensNow(new Date()).date;
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(until) && until >= today;
  const hasOldPrice = typeof props.published?.oldPrice === "number";

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      await patchPublishedOffer(client, props.id, Boolean(props.draft), {
        set: { validUntil: until },
        unset: ["soldOut"],
      });
      setResult({
        tone: "positive",
        message: `Η προσφορά ισχύει έως ${formatDays(until, until)}. Το site ενημερώνεται σε λίγα λεπτά.`,
      });
    } catch (error) {
      setResult({ tone: "critical", message: `Δεν έγινε η ανανέωση: ${(error as Error).message}` });
    } finally {
      setBusy(false);
    }
  }

  return {
    label: "Ανανέωση",
    title: props.published ? undefined : "Η προσφορά δεν είναι δημοσιευμένη.",
    disabled: !props.published,
    onHandle: () => {
      setUntil(addDays(today, 14));
      setResult(null);
      setOpen(true);
    },
    dialog: open
      ? {
          type: "dialog",
          header: "Ανανέωση προσφοράς",
          onClose: () => setOpen(false),
          content: (
            <Stack gap={4}>
              <Stack gap={3}>
                <Text as="label" htmlFor="renew-until" size={1} weight="semibold">
                  Ισχύει έως και
                </Text>
                <TextInput
                  id="renew-until"
                  type="date"
                  min={today}
                  value={until}
                  onChange={(event) => setUntil(event.currentTarget.value)}
                />
                <Flex gap={2} wrap="wrap">
                  {QUICK_DAYS.map((days) => (
                    <Button
                      key={days}
                      mode="ghost"
                      text={`Σε ${days} ημέρες`}
                      onClick={() => setUntil(addDays(today, days))}
                    />
                  ))}
                </Flex>
              </Stack>
              {hasOldPrice && (
                <Card padding={3} radius={2} tone="caution">
                  <Text size={1}>
                    Ελέγξτε την «Αρχική τιμή»: πρέπει να είναι η χαμηλότερη των τελευταίων 30 ημερών.
                  </Text>
                </Card>
              )}
              <Button
                tone="primary"
                text="Ανανέωση"
                disabled={!valid || busy}
                loading={busy}
                onClick={() => void run()}
              />
              {result && (
                <Card padding={3} radius={2} tone={result.tone}>
                  <Text size={1}>{result.message}</Text>
                </Card>
              )}
            </Stack>
          ),
        }
      : null,
  };
};

renewOfferAction.displayName = "RenewOfferAction";
