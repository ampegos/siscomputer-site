import { useState } from "react";
import { Box, Button, Card, Flex, Stack, Text, TextArea } from "@sanity/ui";
import { useClient, type DocumentActionComponent } from "sanity";
import { apiVersion } from "../api";

/** Server function that asks DeepSeek for the post: functions/api/offer-post.ts */
const ENDPOINT = "/api/offer-post";
const SITE = "https://siscomputer.gr";

type Kit = { post: string | null; error: string | null };

/**
 * «Κιτ προώθησης»: everything needed to promote a published offer in one
 * place: a Facebook post written by DeepSeek, the share pictures, the window
 * poster and the tagged link. Nothing is posted or changed in the offer.
 */
export const promoKitAction: DocumentActionComponent = (props) => {
  const client = useClient({ apiVersion });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kit, setKit] = useState<Kit>({ post: null, error: null });
  const [copied, setCopied] = useState("");

  const published = props.published as { slug?: { current?: string } } | null;
  const slug = published?.slug?.current;
  const page = slug ? `${SITE}/prosfores/${slug}/` : null;

  async function writePost() {
    setBusy(true);
    setKit({ post: null, error: null });
    const nonce = crypto.randomUUID() + crypto.randomUUID();
    try {
      // A private document, not the offer: writing it changes nothing on the site.
      await client.createOrReplace({
        _id: `promoRequest.${props.id}`,
        _type: "promoRequest",
        nonce,
        at: new Date().toISOString(),
      });
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: props.id, nonce }),
      });
      // The reply is streamed: spaces while DeepSeek writes, then the JSON.
      const text = await response.text().catch(() => "");
      let data: { post?: string; error?: string } | null = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
      if (!data?.post) throw new Error(data?.error || `Σφάλμα ${response.status}. Δοκιμάστε ξανά.`);
      setKit({ post: data.post, error: null });
    } catch (error) {
      setKit({ post: null, error: (error as Error).message });
    } finally {
      await client.delete(`promoRequest.${props.id}`).catch(() => undefined);
      setBusy(false);
    }
  }

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied("");
    }
  }

  const links = page
    ? [
        { label: "Εικόνα για σύνδεσμο (1200×630)", href: `${page}share.png` },
        { label: "Τετράγωνη εικόνα για post/story (1080×1080)", href: `${page}square.png` },
        { label: "Αφίσα βιτρίνας για εκτύπωση (A4)", href: `${page}afisa/` },
      ]
    : [];

  return {
    label: "Κιτ προώθησης",
    title: slug ? undefined : "Δημοσιεύστε πρώτα την προσφορά.",
    disabled: !slug,
    onHandle: () => {
      setOpen(true);
      setCopied("");
    },
    dialog: open && page
      ? {
          type: "dialog",
          header: "Κιτ προώθησης",
          onClose: () => setOpen(false),
          content: (
            <Stack space={4}>
              <Text size={1} muted>
                Οι εικόνες και η αφίσα δείχνουν την προσφορά όπως είναι δημοσιευμένη. Μετά από αλλαγή και
                Publish, ενημερώνονται σε λίγα λεπτά.
              </Text>

              <Stack space={3}>
                <Text weight="semibold">Post για Facebook</Text>
                {kit.post ? (
                  <>
                    <TextArea rows={10} value={kit.post} readOnly />
                    <Flex gap={2}>
                      <Button text="Αντιγραφή κειμένου" tone="primary" onClick={() => void copy("post", kit.post!)} />
                      <Button text="Νέο κείμενο" mode="ghost" disabled={busy} onClick={() => void writePost()} />
                    </Flex>
                  </>
                ) : (
                  <Button
                    text={busy ? "Γράφεται το post…" : "Γράψε post με AI"}
                    tone="primary"
                    disabled={busy}
                    loading={busy}
                    onClick={() => void writePost()}
                  />
                )}
                {kit.error && (
                  <Card padding={3} tone="critical" radius={2}>
                    <Text size={1}>Δεν γράφτηκε post: {kit.error}</Text>
                  </Card>
                )}
                {copied === "post" && <Text size={1}>Το κείμενο αντιγράφηκε.</Text>}
              </Stack>

              <Stack space={3}>
                <Text weight="semibold">Εικόνες και αφίσα</Text>
                {links.map((link) => (
                  <Text key={link.href} size={1}>
                    <a href={link.href} target="_blank" rel="noopener noreferrer">
                      {link.label}
                    </a>
                  </Text>
                ))}
              </Stack>

              <Stack space={3}>
                <Text weight="semibold">Σύνδεσμος για Facebook</Text>
                <Text size={1} muted>
                  Με αυτόν τον σύνδεσμο το Studio μετρά πόσοι ήρθαν από το post σας.
                </Text>
                <Box>
                  <Button
                    text={copied === "link" ? "Ο σύνδεσμος αντιγράφηκε" : "Αντιγραφή συνδέσμου"}
                    mode="ghost"
                    onClick={() => void copy("link", `${page}?utm_source=facebook-post`)}
                  />
                </Box>
              </Stack>
            </Stack>
          ),
        }
      : null,
  };
};

promoKitAction.displayName = "PromoKitAction";
