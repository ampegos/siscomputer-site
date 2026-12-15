import { useEffect, useState } from "react";
import { Card, Flex, Stack, Text } from "@sanity/ui";
import { useClient, useFormValue } from "sanity";
import { apiVersion } from "../api";

type Stats = { views?: number; calls?: number; shares?: number; sources?: Record<string, unknown> };

/** Readable names for the sources the site and the promotion kit tag links with. */
const SOURCE_NAMES: Record<string, string> = {
  direct: "Άμεσα",
  site: "Από το site",
  google: "Google",
  facebook: "Κοινοποίηση στο Facebook",
  facebook_post: "Post του καταστήματος",
  viber: "Viber",
  whatsapp: "WhatsApp",
  link: "Αντιγραμμένος σύνδεσμος",
  share: "Κοινοποίηση από κινητό",
  afisa: "Αφίσα (QR)",
  email: "Email",
  other: "Άλλα sites",
};

/**
 * «Απόδοση»: views, «Κράτηση» presses and shares of this offer, counted by
 * functions/api/track.ts into offerStats.<offer id>. Read-only; stores nothing.
 */
export function OfferStats() {
  const client = useClient({ apiVersion });
  const rawId = useFormValue(["_id"]) as string | undefined;
  const id = rawId?.replace(/^drafts\./, "");
  const [stats, setStats] = useState<Stats | null | undefined>(undefined);

  useEffect(() => {
    if (!id) return;
    const query = `*[_id == $id][0]{ views, calls, shares, sources }`;
    const params = { id: `offerStats.${id}` };
    client.fetch<Stats | null>(query, params).then(setStats, () => setStats(null));
    // Live: counts go up while the editor has the offer open.
    const subscription = client
      .listen(query, params, { visibility: "query" })
      .subscribe(() => void client.fetch<Stats | null>(query, params).then(setStats, () => undefined));
    return () => subscription.unsubscribe();
  }, [client, id]);

  if (stats === undefined) return <Text size={1} muted>Φόρτωση…</Text>;
  if (!stats?.views && !stats?.calls && !stats?.shares) {
    return (
      <Text size={1} muted>
        Δεν υπάρχουν μετρήσεις ακόμη. Εμφανίζονται όταν η προσφορά είναι δημοσιευμένη και την ανοίξουν επισκέπτες.
      </Text>
    );
  }

  const sources = Object.entries(stats.sources ?? {})
    .filter((entry): entry is [string, number] => typeof entry[1] === "number" && entry[1] > 0 && !entry[0].startsWith("_"))
    .sort((a, b) => b[1] - a[1]);
  const views = stats.views ?? 0;

  return (
    <Stack space={4}>
      <Flex gap={3} wrap="wrap">
        <Figure value={views} label="προβολές" />
        <Figure value={stats.calls ?? 0} label="πατήματα «Κράτηση»" />
        <Figure value={stats.shares ?? 0} label="κοινοποιήσεις" />
      </Flex>
      {sources.length > 0 && (
        <Stack space={2}>
          <Text size={1} weight="semibold">
            Από πού ήρθαν
          </Text>
          {sources.map(([key, count]) => (
            <Flex key={key} justify="space-between" gap={3}>
              <Text size={1}>{SOURCE_NAMES[key] ?? key}</Text>
              <Text size={1} muted>
                {count} ({views ? Math.round((count / views) * 100) : 0}%)
              </Text>
            </Flex>
          ))}
        </Stack>
      )}
      <Text size={0} muted>
        Οι «Κράτηση» μετρούν πατήματα στο κουμπί κλήσης από το site, όχι κλήσεις που ολοκληρώθηκαν.
      </Text>
    </Stack>
  );
}

function Figure({ value, label }: { value: number; label: string }) {
  return (
    <Card padding={3} radius={2} tone="primary" style={{ minWidth: 120 }}>
      <Stack space={2}>
        <Text size={4} weight="bold">
          {value.toLocaleString("el-GR")}
        </Text>
        <Text size={1} muted>
          {label}
        </Text>
      </Stack>
    </Card>
  );
}
