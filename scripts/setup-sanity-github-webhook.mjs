/**
 * Creates the Sanity → GitHub Actions webhook that rebuilds siscomputer.gr
 * when a published post, offer, special hours, service or shop details document is created, updated, or deleted.
 *
 * Required env:
 *   SANITY_AUTH_TOKEN  Personal or robot token that can manage project webhooks
 *   GITHUB_PAT         PAT with Contents read/write (or classic repo scope)
 */
const projectId = "zrrlaow7";
const dataset = "production";
const apiVersion = "v2025-02-19";
const repo = "ampegos/siscomputer-site";
const hookName = "Rebuild site on post publish";
const listUrl = `https://${projectId}.api.sanity.io/${apiVersion}/hooks/projects/${projectId}`;

const sanityToken = process.env.SANITY_AUTH_TOKEN;
const githubPat = process.env.GITHUB_PAT;

if (!sanityToken || !githubPat) {
  console.error("Set SANITY_AUTH_TOKEN and GITHUB_PAT before running this script.");
  process.exit(1);
}

const authHeaders = {
  Authorization: `Bearer ${sanityToken}`,
  "Content-Type": "application/json",
};

const listResponse = await fetch(listUrl, { headers: authHeaders });
if (!listResponse.ok) {
  console.error("Failed to list Sanity webhooks:", listResponse.status, await listResponse.text());
  process.exit(1);
}

const listed = await listResponse.json();
const hooks = Array.isArray(listed) ? listed : listed?.hooks || listed?.data || [];
for (const hook of hooks) {
  if (hook?.name !== hookName) continue;
  const id = hook.id || hook._id;
  if (!id) continue;
  const deleteResponse = await fetch(`${listUrl}/${id}`, {
    method: "DELETE",
    headers: authHeaders,
  });
  if (!deleteResponse.ok && deleteResponse.status !== 404) {
    console.error("Failed to delete old webhook:", deleteResponse.status, await deleteResponse.text());
    process.exit(1);
  }
  console.log(`Removed previous webhook ${id}`);
}

const body = {
  type: "document",
  name: hookName,
  description: "Triggers GitHub Actions to rebuild siscomputer.gr after a content publish.",
  url: `https://api.github.com/repos/${repo}/dispatches`,
  dataset,
  includeDrafts: false,
  includeAllVersions: false,
  httpMethod: "POST",
  apiVersion: "v2021-03-25",
  rule: {
    on: ["create", "update", "delete"],
    filter: '_type in ["post", "offer", "specialHours", "service", "shopSettings"]',
    projection: `{
  "event_type": "sanity-content-changed",
  "client_payload": {
    "documentId": _id,
    "documentType": _type
  }
}`,
  },
  headers: {
    Authorization: `Bearer ${githubPat}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  },
};

const createResponse = await fetch(listUrl, {
  method: "POST",
  headers: authHeaders,
  body: JSON.stringify(body),
});

if (!createResponse.ok) {
  console.error("Failed to create webhook:", createResponse.status, await createResponse.text());
  process.exit(1);
}

const created = await createResponse.json();
console.log("Webhook ready:", created.id || created._id || hookName);
