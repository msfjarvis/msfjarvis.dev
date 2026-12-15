export type OpenLibraryBook = {
  bookTitle: string;
  bookAuthors: Array<string>;
  bookCover: string;
  bookCoverAlt: string;
  bookSeries: string;
  bookSeriesNumber: string;
  bookPublishedYear: number | undefined;
};

export type LookupOptions = {
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
  maxAuthors?: number;
};

type JsonValue = string | number | boolean | null | Array<JsonValue> | JsonObject;

interface JsonObject {
  [key: string]: JsonValue;
}

type Series = { name: string; number: string };

const cache = new Map<string, Promise<OpenLibraryBook>>();
const WORK_PATH = /^\/(works)\/(OL\d+W)(?:\/[^/]*)*\/?$/i;
const EDITION_PATH = /^\/(books)\/(OL\d+M)(?:\/[^/]*)*\/?$/i;
const MAX_AUTHORS = 4;

export function parseOpenLibraryUrl(
  input: string,
): { kind: "work"; key: string } | { kind: "edition"; key: string } | undefined {
  let url: URL;

  try {
    url = new URL(input.trim());
  } catch {
    return undefined;
  }

  if (url.protocol !== "https:" || url.hostname !== "openlibrary.org" || url.port !== "") {
    return undefined;
  }

  const work = WORK_PATH.exec(url.pathname);

  if (work) {
    return { kind: "work", key: work[2].toUpperCase() };
  }

  const edition = EDITION_PATH.exec(url.pathname);

  if (edition) {
    return { kind: "edition", key: edition[2].toUpperCase() };
  }

  return undefined;
}

export function clearOpenLibraryCache(): void {
  cache.clear();
}

export async function lookupOpenLibraryBook(
  input: string,
  options: LookupOptions = {},
): Promise<OpenLibraryBook> {
  const parsed = parseOpenLibraryUrl(input);

  if (!parsed) {
    throw new Error("Enter an exact HTTPS Open Library work or edition URL.");
  }

  const canonical = `${parsed.kind}:${parsed.key}`;

  // Test/custom fetchers and non-default limits must never share production data.
  const canCache =
    options.fetch === undefined &&
    options.timeoutMs === undefined &&
    options.maxAuthors === undefined;

  if (canCache) {
    const cached = cache.get(canonical);

    if (cached) {
      return cached;
    }

    const request = lookup(parsed, options);
    cache.set(canonical, request);
    request.catch(() => cache.delete(canonical));

    return request;
  }

  return lookup(parsed, options);
}

async function lookup(
  parsed: NonNullable<ReturnType<typeof parseOpenLibraryUrl>>,
  options: LookupOptions,
): Promise<OpenLibraryBook> {
  const fetcher = options.fetch ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const deadline = Date.now() + timeoutMs;

  const edition =
    parsed.kind === "edition"
      ? await getJson(fetcher, `/books/${parsed.key}.json`, deadline)
      : undefined;

  const workKey = parsed.kind === "work" ? parsed.key : workKeyFromEdition(edition);
  const work = await getJson(fetcher, `/works/${workKey}.json`, deadline);

  const authors = await authorNames(
    work.authors,
    fetcher,
    deadline,
    options.maxAuthors ?? MAX_AUTHORS,
  );

  const editionCover = coverUrl(edition?.covers);
  const workCover = coverUrl(work.covers);
  const title = stringValue(edition?.title) || stringValue(work.title);
  const series = normalizeSeries(edition?.series ?? work.series);
  const year = publishedYear(edition?.publish_date) ?? numberValue(work.first_publish_year);

  if (!title) {
    throw new Error("Open Library returned a record without a title.");
  }

  return {
    bookTitle: title,
    bookAuthors: authors,
    bookCover: editionCover || workCover,
    bookCoverAlt: `Cover of ${title}`,
    bookSeries: series.name,
    bookSeriesNumber: series.number,
    bookPublishedYear: year,
  };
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

function propertyValue(value: JsonValue | undefined, key: string): JsonValue | undefined {
  return isJsonObject(value) ? value[key] : undefined;
}

function workKeyFromEdition(edition: JsonObject | undefined): string {
  const works = propertyValue(edition, "works");
  const firstWork = Array.isArray(works) ? works[0] : undefined;
  const key = propertyValue(firstWork, "key");

  if (!isString(key)) {
    throw new Error("Open Library edition has no work identity.");
  }

  const path = /^\/works\/(OL\d+W)\/?$/i.exec(key);

  if (path) {
    return path[1].toUpperCase();
  }

  const url = parseOpenLibraryUrl(key);

  if (url?.kind === "work") {
    return url.key;
  }

  throw new Error("Open Library edition has no work identity.");
}

async function authorNames(
  entries: JsonValue | undefined,
  fetcher: typeof globalThis.fetch,
  deadline: number,
  maxAuthors: number,
): Promise<Array<string>> {
  if (!Array.isArray(entries)) {
    return [];
  }

  const keys = entries
    .slice(0, Math.max(0, Math.min(maxAuthors, MAX_AUTHORS)))
    .map((entry) => {
      const author = propertyValue(entry, "author");

      return propertyValue(author, "key") ?? propertyValue(entry, "key");
    })
    .filter((key): key is string => isString(key) && /^\/authors\/OL\d+A$/i.test(key));

  const names: Array<string> = [];

  for (const key of keys) {
    const author = await getJson(fetcher, `${key}.json`, deadline);
    const name = stringValue(author.name);

    if (name) {
      names.push(name);
    }
  }

  return names;
}

async function getJson(
  fetcher: typeof globalThis.fetch,
  path: string,
  deadline: number,
): Promise<JsonObject> {
  const remaining = deadline - Date.now();

  if (remaining <= 0) {
    throw new Error("Open Library request timed out.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remaining);

  try {
    const response = await fetcher(`https://openlibrary.org${path}`, {
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Open Library request failed (${response.status}).`);
    }

    const data: JsonValue = await response.json();

    if (!isJsonObject(data)) {
      throw new Error("Open Library returned invalid JSON.");
    }

    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Open Library request timed out.", { cause: error });
    }

    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("Open Library request timed out.", { cause: error });
    }

    throw error instanceof Error ? error : new Error("Open Library request failed.");
  } finally {
    clearTimeout(timer);
  }
}

function coverUrl(covers: JsonValue | undefined): string {
  const id = Array.isArray(covers)
    ? covers.find((value) => Number.isInteger(value) && Number(value) > 0)
    : undefined;

  return id === undefined ? "" : `https://covers.openlibrary.org/b/id/${id}-L.jpg`;
}

function normalizeSeries(value: JsonValue | undefined): Series {
  const item = Array.isArray(value) ? value[0] : value;

  if (isString(item)) {
    return { name: item, number: "" };
  }

  if (isJsonObject(item)) {
    return {
      name: stringValue(propertyValue(item, "name")),
      number: stringValue(propertyValue(item, "number")),
    };
  }

  return { name: "", number: "" };
}

function publishedYear(value: JsonValue | undefined): number | undefined {
  const match = isString(value) && /(?:^|\D)(1[0-9]{3}|20[0-9]{2}|21[0-9]{2})(?:\D|$)/.exec(value);

  return match ? Number(match[1]) : undefined;
}

function stringValue(value: JsonValue | undefined): string {
  return isString(value)
    ? value.trim()
    : value === null || value === undefined
      ? ""
      : String(value).trim();
}

function numberValue(value: JsonValue | undefined): number | undefined {
  return Object.is(value, Number(value)) && value !== null && value !== undefined
    ? Number(value)
    : undefined;
}
