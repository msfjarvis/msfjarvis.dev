import { load } from "cheerio";

export type MastodonContentPart = { text: string; href?: string };

export interface MastodonStatus {
  canonicalUrl: string;
  richParagraphs: Array<Array<MastodonContentPart>>;
  createdAt: string;
  author: { displayName: string; account: string };
  images: Array<{ url: string; alt: string }>;
  attachments: Array<{ url: string; label: string }>;
}

type JsonValue = string | number | boolean | null | Array<JsonValue> | JsonObject | MastodonStatus;

interface JsonObject {
  [key: string]: JsonValue;
}

interface ParsedStatusUrl {
  canonicalUrl: string;
  endpoint: string;
  instance: string;
}

function isString(value: JsonValue | undefined): value is string {
  return value === String(value);
}

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return (
    value !== null &&
    value !== undefined &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function httpUrl(value: JsonValue | undefined): string | undefined {
  if (!isString(value)) {
    return undefined;
  }

  try {
    const url = new URL(value);

    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function parseStatusUrl(value: string): ParsedStatusUrl {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid Mastodon status URL");
  }

  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
    throw new Error("Invalid Mastodon status URL");
  }

  const statusId = url.pathname.match(/^\/@[^/]+\/(\d+)$/)?.[1];

  if (!statusId) {
    throw new Error("Invalid Mastodon status URL");
  }

  url.search = "";
  url.hash = "";
  url.protocol = "https:";

  return {
    canonicalUrl: url.toString(),
    endpoint: new URL(`/api/v1/statuses/${statusId}`, url.origin).toString(),
    instance: url.hostname,
  };
}

interface ContentNode {
  type: string;
  data?: string;
  name?: string;
  attribs?: Record<string, string>;
  children?: Array<ContentNode>;
}

function normalizeRichContent(value: string): Array<Array<MastodonContentPart>> {
  const $ = load(value, undefined, false);
  $("script, style").remove();

  const parts = (nodes: Array<ContentNode>, href?: string): Array<MastodonContentPart> =>
    nodes.flatMap((node): Array<MastodonContentPart> => {
      if (node.type === "text") {
        return [{ text: node.data ?? "", ...(href && { href }) }];
      }

      if (node.name === "br") {
        return [{ text: "\n" }];
      }

      const link = node.name === "a" ? httpUrl(node.attribs?.href) : href;

      return parts(node.children ?? [], link);
    });

  const paragraphs = $("p").toArray();

  return (paragraphs.length ? paragraphs : [$.root().get(0)])
    .filter((node) => node !== undefined)
    .map((node) => parts(node.children))
    .filter((paragraph) => paragraph.some((part) => part.text.trim()));
}

function requiredRecord(value: JsonValue | undefined, label: string): JsonObject {
  if (!isJsonObject(value)) {
    throw new Error(`Invalid Mastodon status: ${label}`);
  }

  return value;
}

function parseTimestamp(value: JsonValue | undefined): string {
  if (!isString(value)) {
    throw new Error("Invalid Mastodon status: created_at");
  }

  const timestamp = new Date(value);

  if (Number.isNaN(timestamp.getTime())) {
    throw new Error("Invalid Mastodon status: created_at");
  }

  return timestamp.toISOString();
}

function accountAddress(acct: string, instance: string): string {
  return acct.includes("@") ? `@${acct}` : `@${acct}@${instance}`;
}

export function getMastodonSnapshotKey(url: string): string {
  return parseStatusUrl(url).canonicalUrl;
}

function normalizeStatus(value: JsonValue, requested: ParsedStatusUrl): MastodonStatus {
  const data = requiredRecord(value, "payload");

  if (!isString(data.content)) {
    throw new Error("Invalid Mastodon status: content");
  }

  const account = requiredRecord(data.account, "account");

  if (!isString(account.display_name) || !isString(account.acct)) {
    throw new Error("Invalid Mastodon status: account");
  }

  const images: MastodonStatus["images"] = [];
  const attachments: MastodonStatus["attachments"] = [];
  const media = Array.isArray(data.media_attachments) ? data.media_attachments : [];

  for (const item of media) {
    if (!isJsonObject(item)) {
      continue;
    }

    const url = httpUrl(item.url);

    if (!url) {
      continue;
    }

    const label = isString(item.description) ? item.description : url;

    if (item.type === "image") {
      images.push({ url, alt: label });
    } else {
      attachments.push({ url, label });
    }
  }

  return {
    canonicalUrl: requested.canonicalUrl,
    richParagraphs: normalizeRichContent(data.content),
    createdAt: parseTimestamp(data.created_at),
    author: {
      displayName: account.display_name,
      account: accountAddress(account.acct, requested.instance),
    },
    images,
    attachments,
  };
}

function snapshotString(value: JsonValue | undefined, label: string): string {
  if (!isString(value)) {
    throw new Error(`Invalid Mastodon status snapshot: ${label}`);
  }

  return value;
}

function snapshotList(
  value: JsonValue | undefined,
  label: string,
  fields: ReadonlyArray<string>,
): Array<Record<string, string>> {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid Mastodon status snapshot: ${label}`);
  }

  return value.map((item, index) => {
    const record = requiredRecord(item, `${label}[${index}]`);

    return Object.fromEntries(
      fields.map((field) => [field, snapshotString(record[field], `${label}[${index}].${field}`)]),
    );
  });
}

function normalizeSnapshot(value: JsonValue, canonicalUrl: string): MastodonStatus {
  const data = requiredRecord(value, "payload");

  if (data.canonicalUrl !== canonicalUrl) {
    throw new Error("Invalid Mastodon status snapshot: canonicalUrl");
  }

  const author = requiredRecord(data.author, "author");

  const images = snapshotList(data.images, "images", ["url", "alt"]).map(({ url, alt }) => ({
    url,
    alt,
  }));

  const attachments = snapshotList(data.attachments, "attachments", ["url", "label"]).map(
    ({ url, label }) => ({ url, label }),
  );

  const richParagraphs = data.richParagraphs;

  if (!Array.isArray(richParagraphs)) {
    throw new Error("Invalid Mastodon status snapshot: richParagraphs");
  }

  return {
    canonicalUrl,
    richParagraphs: richParagraphs.map((paragraph) => {
      if (!Array.isArray(paragraph)) {
        throw new Error("Invalid Mastodon status snapshot: richParagraphs");
      }

      return paragraph.map((part) => {
        const record = requiredRecord(part, "richParagraphs part");
        const text = snapshotString(record.text, "richParagraphs text");
        const href = httpUrl(record.href);

        return { text, ...(href && { href }) };
      });
    }),
    createdAt: parseTimestamp(data.createdAt),
    author: {
      displayName: snapshotString(author.displayName, "author.displayName"),
      account: snapshotString(author.account, "author.account"),
    },
    images,
    attachments,
  };
}

/** Load a checked-in status snapshot; builds never fall back to the network. */
export function getMastodonStatusSnapshot(input: {
  url: string;
  snapshots: Record<string, JsonValue>;
}): MastodonStatus {
  const canonicalUrl = getMastodonSnapshotKey(input.url);
  const snapshot = input.snapshots[canonicalUrl];

  if (!snapshot) {
    throw new Error(
      `Missing Mastodon status snapshot for ${canonicalUrl}. Run pnpm mastodon:refresh.`,
    );
  }

  return normalizeSnapshot(snapshot, canonicalUrl);
}

export async function fetchMastodonStatus(input: {
  url: string;
  fetchImpl?: typeof fetch;
}): Promise<MastodonStatus> {
  const requested = parseStatusUrl(input.url);
  let response: Response;

  try {
    response = await (input.fetchImpl ?? fetch)(requested.endpoint, {
      redirect: "manual",
    });
  } catch (error) {
    throw new Error(`Mastodon status request failed for ${requested.endpoint}`, { cause: error });
  }

  if (!response.ok) {
    throw new Error(`Mastodon status request failed with HTTP ${response.status}`);
  }

  let payload: JsonValue;

  try {
    payload = await response.json();
  } catch (error) {
    throw new Error("Failed to parse Mastodon status JSON", { cause: error });
  }

  return normalizeStatus(payload, requested);
}
