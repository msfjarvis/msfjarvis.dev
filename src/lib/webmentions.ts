export type WebmentionsCollection = "posts" | "notes" | "weeknotes";

export interface BuildManifestEntryInput {
  collection: WebmentionsCollection;
  id: string;
  data: { lastmod?: Date };
  siteUrl: string;
  workersCi: boolean;
}

export interface WebmentionsManifestEntry {
  url: string;
  lastmod: string;
}

export interface WebmentionsManifest {
  schemaVersion: number;
  siteOrigin: string;
  generatedAt: string;
  entries: Array<WebmentionsManifestEntry>;
}

export interface WebmentionSendEvent {
  pageUrl: string;
  reason: "publish" | "update" | "delete";
}

export interface WebmentionSendResult {
  pageUrl: string;
  reason: WebmentionSendEvent["reason"];
  ok: boolean;
  status: number | null;
  detail: string;
}

export function buildManifestEntry(
  input: BuildManifestEntryInput,
): WebmentionsManifestEntry | null {
  const { collection, id, data, siteUrl, workersCi } = input;

  const lastmod = data.lastmod;

  if (!isDate(lastmod) || Number.isNaN(lastmod.valueOf())) {
    if (workersCi) {
      return null;
    }

    throw new Error(`Missing or invalid lastmod for ${collection}/${id}`);
  }

  const urlPath = `${collection}/${id}/`;

  return {
    url: new URL(urlPath, `${siteUrl}/`).toString(),
    lastmod: lastmod.toISOString(),
  };
}

export function buildManifest(input: {
  siteUrl: string;
  generatedAt: Date;
  entries: Array<WebmentionsManifestEntry>;
}): WebmentionsManifest {
  return {
    schemaVersion: 2,
    siteOrigin: input.siteUrl,
    generatedAt: input.generatedAt.toISOString(),
    entries: [...input.entries].sort((a, b) => a.url.localeCompare(b.url)),
  };
}

interface ManifestRecord {
  schemaVersion?: unknown;
  siteOrigin?: unknown;
  generatedAt?: unknown;
  entries?: unknown;
  url?: unknown;
  lastmod?: unknown;
}

function isDate(value: unknown): value is Date {
  return Object.prototype.toString.call(value) === "[object Date]";
}

function isRecord(value: unknown): value is ManifestRecord {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function isString(value: unknown): value is string {
  try {
    return String.prototype.valueOf.call(value) === value;
  } catch {
    return false;
  }
}

export function isWebmentionsManifest(value: unknown): value is WebmentionsManifest {
  if (!isRecord(value) || value.schemaVersion !== 2) {
    return false;
  }

  if (!isString(value.siteOrigin) || !isString(value.generatedAt)) {
    return false;
  }

  if (!Array.isArray(value.entries)) {
    return false;
  }

  return value.entries.every(
    (entry) => isRecord(entry) && isString(entry.url) && isString(entry.lastmod),
  );
}

export function diffManifests(
  previous: WebmentionsManifest,
  next: WebmentionsManifest,
): Array<WebmentionSendEvent> {
  const previousMap = new Map(previous.entries.map((entry) => [entry.url, entry.lastmod]));
  const nextMap = new Map(next.entries.map((entry) => [entry.url, entry.lastmod]));
  const events: Array<WebmentionSendEvent> = [];

  for (const [url, lastmod] of previousMap) {
    if (!nextMap.has(url)) {
      events.push({ pageUrl: url, reason: "delete" });
      continue;
    }

    if (nextMap.get(url) !== lastmod) {
      events.push({ pageUrl: url, reason: "update" });
    }
  }

  for (const [url] of nextMap) {
    if (!previousMap.has(url)) {
      events.push({ pageUrl: url, reason: "publish" });
    }
  }

  return events.sort(
    (a, b) => a.pageUrl.localeCompare(b.pageUrl) || a.reason.localeCompare(b.reason),
  );
}

export function formatSendSummary(results: Array<WebmentionSendResult>): string {
  const headers = ["pageUrl", "reason", "result", "detail"] as const;

  const rows = results.map((result) => ({
    pageUrl: result.pageUrl,
    reason: result.reason,
    result: result.ok ? "success" : "failed",
    detail: result.status === null ? result.detail : `${result.status} ${result.detail}`.trim(),
  }));

  const widths = headers.map((header) =>
    Math.max(header.length, ...rows.map((row) => row[header].length)),
  );

  const pad = (value: string, index: number) => value.padEnd(widths[index]);
  const render = (values: Array<string>) => values.map(pad).join(" | ");

  return [
    render(headers.map(String)),
    widths.map((width) => "-".repeat(width)).join("-|-"),
    ...rows.map((row) => render(headers.map((header) => row[header]))),
  ].join("\n");
}

export async function sendEvents(input: {
  events: Array<WebmentionSendEvent>;
  workerOrigin: string;
  authToken: string;
  fetchImpl?: typeof fetch;
}): Promise<Array<WebmentionSendResult>> {
  const fetchImpl = input.fetchImpl ?? fetch;

  return Promise.all(
    input.events.map(async (event) => {
      try {
        const response = await fetchImpl(new URL("/send", input.workerOrigin), {
          method: "POST",
          headers: {
            Authorization: `Bearer ${input.authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(event),
        });

        const detail = response.statusText || (response.ok ? "OK" : "Request failed");

        return {
          pageUrl: event.pageUrl,
          reason: event.reason,
          ok: response.ok,
          status: response.status,
          detail,
        };
      } catch (error) {
        return {
          pageUrl: event.pageUrl,
          reason: event.reason,
          ok: false,
          status: null,
          detail: error instanceof Error ? error.message : String(error),
        };
      }
    }),
  );
}
