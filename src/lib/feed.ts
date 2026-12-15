import { AUTHOR_NAME, SITE_URL } from "../consts";
import { getContentCacheKey } from "../utils";
import {
  restoreFootnotesForFeeds,
  simplifyCodeBlocksForFeeds,
  sizeMediaForFeeds,
} from "./feed-html.ts";
import { addMermaidSvgNamespace } from "./feed-mermaid.ts";
import mdxRenderer from "@astrojs/mdx/server.js";
import type { APIContext } from "astro";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { render } from "astro:content";
import type { CollectionEntry } from "astro:content";
import { load } from "cheerio";

/** Maximum number of entries to include in any feed. */
const FEED_MAX_ENTRIES = 40;

// --- Types ---

/** Supported feed format param values (match the [format] page param). */
export type FeedFormat = "rss.xml" | "atom.xml" | "feed.json";

/** Normalised item shape used by all serializers. */
export interface FeedItem {
  title: string;
  url: string;
  date: Date;
  guid?: string; // defaults to url
  html?: string;
  summary?: string;
}

/** Entries supported by the site's post-like feeds. */
export type FeedEntry = CollectionEntry<"posts" | "notes" | "weeknotes">;

/** One collection's contribution to a multi-source feed. */
export interface FeedSource {
  entries: Array<FeedEntry>;
  urlBuilder: (entry: FeedEntry, origin: string) => string;
}

/** A function that turns pre-built FeedItems into an HTTP Response. */
export type FeedSerializer = (opts: {
  title: string;
  description: string;
  selfPath: string;
  context: APIContext;
  items: Array<FeedItem>;
}) => Response;

/** Config passed to createFeedEndpoint. */
export interface FeedEndpointConfig {
  /**
   * Called once per GET request to return the sources for this feed.
   * context is provided in case the implementation needs site/request info,
   * but most implementations will just call getCollection() here.
   */
  getSources: () => Promise<Array<FeedSource>>;
  title: string;
  description: string;
  /**
   * Given a format filename (e.g. "atom.xml"), return the canonical
   * self-path for this feed (e.g. "/notes/atom.xml").
   */
  selfPath: (format: FeedFormat) => string;
}

// --- XML helpers ---

/** Escape a string for safe embedding in XML text or attributes. */
export function escapeXml(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Convert root-relative URLs in src/href attributes to absolute URLs. */
function absolutizeUrls(html: string, origin: string): string {
  return html.replaceAll(/(src|href)="\/(?!\/)/g, `$1="${origin}/`);
}

// --- AstroContainer helpers ---

/**
 * Create an AstroContainer with the MDX renderer for server-side rendering.
 *
 * The Cloudflare adapter prerenders in workerd where `import.meta.url` is not a
 * valid URL, which causes `AstroContainer.create()` → `createManifest()` →
 * `new URL(import.meta.url)` to throw. We temporarily patch the global URL
 * constructor so invalid URLs fall back to `file://<cwd>/`.
 */
async function createContainer() {
  const OrigURL = globalThis.URL;

  const SafeURL = class extends OrigURL {
    constructor(url: string | URL, base?: string | URL) {
      try {
        super(url, base);
      } catch {
        super("file:///tmp/astro-container/");
      }
    }
  };

  globalThis.URL = SafeURL;

  try {
    const container = await AstroContainer.create();
    container.addServerRenderer({ renderer: mdxRenderer });

    return container;
  } finally {
    globalThis.URL = OrigURL;
  }
}

/**
 * Feeds are built per-format (rss/atom/json) and per-grouping (tag,
 * category, collection), so the same entry is frequently re-rendered many
 * times over in a single build. AstroContainer creation and per-entry
 * rendering (MDX render + two cheerio passes) are the expensive parts of
 * feed generation, so both are memoized process-wide: the container is a
 * singleton, and rendered entry HTML is cached by collection+id. This is
 * safe because entry content and the site origin are both fixed for the
 * lifetime of a single build/request process.
 */
let containerPromise: ReturnType<typeof createContainer> | undefined;

function getSharedContainer() {
  if (!containerPromise) {
    containerPromise = createContainer();
  }

  return containerPromise;
}

const entryHtmlCache = new Map<string, Promise<string>>();

/** Remove duplicate images from lightbox components for feeds. */
function removeLightboxDuplicates(html: string): string {
  const $ = load(html);
  $("[data-image-lightbox]").each((_, figure) => {
    const $figure = $(figure);
    const $trigger = $figure.find("[data-lightbox-trigger]").first();

    if ($trigger.length > 0) {
      const imageHtml = $trigger.find("picture, img").first().prop("outerHTML");

      if (!imageHtml) {
        throw Error("Failed to extract lightbox image for feeds, has the layout changed?");
      }

      $trigger.replaceWith(imageHtml);
    }
  });
  $("[data-lightbox-container]").remove();
  $("script").remove();

  return $.html();
}

function mermaidSvgToFeedImage(svgHtml: string): string {
  const svg = addMermaidSvgNamespace(svgHtml);
  const src = `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;

  return `<img src="${src}" alt="Mermaid diagram" loading="lazy" decoding="async" />`;
}

function flattenMermaidSvgs(html: string): string {
  const $ = load(html);
  $(".mermaid-diagram").each((_, diagram) => {
    const $diagram = $(diagram);
    const svgHtml = $diagram.find("svg").first().prop("outerHTML");

    if (!svgHtml) {
      throw Error("Failed to extract Mermaid SVG for feeds, has the markup changed?");
    }

    $diagram.replaceWith(mermaidSvgToFeedImage(svgHtml));
  });
  $("script").remove();

  return $.html();
}

/** Render a single entry to absolute-URL HTML via the container. */
async function renderEntryHtml(
  container: Awaited<ReturnType<typeof createContainer>>,
  entry: FeedEntry,
  origin: string,
): Promise<string> {
  const { Content } = await render(entry);
  let html = await container.renderToString(Content);
  html = restoreFootnotesForFeeds(html);
  html = removeLightboxDuplicates(html);
  html = flattenMermaidSvgs(html);
  html = simplifyCodeBlocksForFeeds(html);
  html = sizeMediaForFeeds(html, entry.collection === "posts" && entry.data.videoFocused);
  const $doc = load(html);
  html = $doc("body").html() ?? html;

  return absolutizeUrls(html, origin);
}

/** Convert a rendered collection entry into a FeedItem, caching rendered HTML by entry. */
async function entryToFeedItem(
  container: Awaited<ReturnType<typeof createContainer>>,
  entry: FeedEntry,
  url: string,
  origin: string,
): Promise<FeedItem> {
  const cacheKey = `${origin}::${entry.collection}::${entry.id}`;
  let htmlPromise = entryHtmlCache.get(cacheKey);

  if (!htmlPromise) {
    htmlPromise = renderEntryHtml(container, entry, origin);
    entryHtmlCache.set(cacheKey, htmlPromise);
  }

  const html = await htmlPromise;

  return {
    title: entry.data.title,
    url,
    date: new Date(entry.data.date),
    summary: entry.data.summary || undefined,
    html,
  };
}

// --- Internal item builder ---

/**
 * Sort, slice, and render a flat list of FeedSources into FeedItems.
 * Shared by all serializers via createFeedEndpoint.
 */
async function buildFeedItems(
  sources: Array<FeedSource>,
  container: Awaited<ReturnType<typeof createContainer>>,
  origin: string,
): Promise<Array<FeedItem>> {
  const allEntries = sources.flatMap((source) =>
    source.entries.map((entry) => ({ entry, source })),
  );

  const sorted = allEntries
    .sort((a, b) => b.entry.data.date.getTime() - a.entry.data.date.getTime())
    .slice(0, FEED_MAX_ENTRIES);

  return Promise.all(
    sorted.map(({ entry, source }) => {
      const url = source.urlBuilder(entry, origin);

      return entryToFeedItem(container, entry, url, origin);
    }),
  );
}

// --- Serializers ---

function requiredSite(context: APIContext): URL {
  if (!context.site) {
    throw new Error("Feed responses require a configured site URL");
  }

  return context.site;
}

/** Produce an RSS 2.0 response. */
export function rssSerializer(opts: {
  title: string;
  description: string;
  selfPath: string;
  context: APIContext;
  items: Array<FeedItem>;
}): Response {
  const { title, description, selfPath, items } = opts;
  const site = requiredSite(opts.context);

  const needsContent = items.some((i) => i.html);

  const ns = [
    needsContent ? 'xmlns:content="http://purl.org/rss/1.0/modules/content/"' : "",
    'xmlns:atom="http://www.w3.org/2005/Atom"',
  ]
    .filter(Boolean)
    .join(" ");

  const xmlItems = items.map((item) => {
    const guid = item.guid || item.url;

    return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.url)}</link>
      <guid>${escapeXml(guid)}</guid>
      ${item.summary ? `<description>${escapeXml(item.summary)}</description>` : ""}
      <pubDate>${item.date.toUTCString()}</pubDate>
      ${item.html ? `<content:encoded><![CDATA[${item.html.replaceAll("]]>", "]]]]><![CDATA[>")}]]></content:encoded>` : ""}
    </item>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet href="/pretty-feed-v3.xsl" type="text/xsl"?>
<rss version="2.0" ${ns}>
  <channel>
    <title>${escapeXml(title)}</title>
    <description>${escapeXml(description)}</description>
    <link>${escapeXml(site.href)}</link>
    <atom:link href="${escapeXml(`${site.origin}${selfPath}`)}" rel="self" type="application/rss+xml"/>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <language>en-us</language>
${xmlItems.join("\n")}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}

/** Produce an Atom 1.0 response. */
export function atomSerializer(opts: {
  title: string;
  description: string;
  selfPath: string;
  context: APIContext;
  items: Array<FeedItem>;
}): Response {
  const { title, description, selfPath, items } = opts;
  const site = requiredSite(opts.context);

  const firstItem = items.at(0);
  const updated = firstItem ? firstItem.date.toISOString() : new Date().toISOString();

  const entries = items
    .map(
      (item) => `  <entry>
    <id>${escapeXml(item.url)}</id>
    <title>${escapeXml(item.title)}</title>
    <link href="${escapeXml(item.url)}"/>
    <published>${item.date.toISOString()}</published>
    <updated>${item.date.toISOString()}</updated>
    ${item.summary ? `<summary>${escapeXml(item.summary)}</summary>` : ""}
    ${item.html ? `<content type="html"><![CDATA[${item.html.replaceAll("]]>", "]]]]><![CDATA[>")}]]></content>` : ""}
  </entry>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escapeXml(`${site.origin}${selfPath}`)}</id>
  <title>${escapeXml(title)}</title>
  <subtitle>${escapeXml(description)}</subtitle>
  <link rel="self" href="${escapeXml(`${site.origin}${selfPath}`)}"/>
  <link rel="alternate" href="${escapeXml(site.href)}"/>
  <author><name>${escapeXml(AUTHOR_NAME)}</name></author>
  <updated>${updated}</updated>
${entries}
</feed>`;

  return new Response(xml, {
    headers: { "Content-Type": "application/atom+xml; charset=utf-8" },
  });
}

/** Produce a JSON Feed 1.1 response. */
export function jsonFeedSerializer(opts: {
  title: string;
  description: string;
  selfPath: string;
  context: APIContext;
  items: Array<FeedItem>;
}): Response {
  const { title, description, selfPath, items } = opts;
  const site = requiredSite(opts.context);

  const feed = {
    version: "https://jsonfeed.org/version/1.1",
    title,
    description,
    home_page_url: site.href,
    feed_url: `${site.origin}${selfPath}`,
    authors: [{ name: AUTHOR_NAME, url: SITE_URL }],
    items: items.map((item) => {
      const feedItem = {
        id: item.url,
        url: item.url,
        title: item.title,
        date_published: item.date.toISOString(),
        summary: item.summary || undefined,
        content_html: item.html || undefined,
      };

      return feedItem;
    }),
  };

  return new Response(JSON.stringify(feed, null, 2), {
    headers: { "Content-Type": "application/feed+json; charset=utf-8" },
  });
}

// --- Factory ---

export const FEED_SERIALIZERS: Record<FeedFormat, FeedSerializer> = {
  "rss.xml": rssSerializer,
  "atom.xml": atomSerializer,
  "feed.json": jsonFeedSerializer,
};

export const FEED_FORMATS: Array<FeedFormat> = ["rss.xml", "atom.xml", "feed.json"];

const FORMAT_MIME_TYPES: Record<FeedFormat, string> = {
  "rss.xml": "application/rss+xml",
  "atom.xml": "application/atom+xml",
  "feed.json": "application/feed+json",
};

const FORMAT_LABELS: Record<FeedFormat, string> = {
  "rss.xml": "RSS",
  "atom.xml": "Atom",
  "feed.json": "JSON Feed",
};

export interface AlternateFeed {
  type: string;
  title: string;
  href: string;
}

/** Module-level registry populated by createFeedEndpoint side effects. */
const _feedRegistry: Array<AlternateFeed> = [];

/**
 * Return all feeds registered by createFeedEndpoint calls in this process.
 * Used by the feed-discovery integration's virtual module.
 */
export function getRegisteredFeeds(): Array<AlternateFeed> {
  return _feedRegistry.map((f) => ({ ...f }));
}

/**
 * Build a feed response from explicitly provided sources.
 *
 * Use this for parameterized endpoints (e.g. per-category, per-tag) that
 * cannot use createFeedEndpoint because they have extra route params beyond
 * `format`. The caller is responsible for calling getStaticPaths and
 * dispatching to this function in GET.
 *
 * Note: does not register into the feed discovery registry — use
 * createFeedEndpoint for feeds that should appear in virtual:site-feeds.
 */
export async function buildFeedFromSources(opts: {
  context: APIContext;
  sources: Array<FeedSource>;
  title: string;
  description: string;
  selfPath: string;
  serializer: FeedSerializer;
}): Promise<Response> {
  const site = requiredSite(opts.context);
  const container = await getSharedContainer();
  const items = await buildFeedItems(opts.sources, container, site.origin);

  return opts.serializer({
    context: opts.context,
    title: opts.title,
    description: opts.description,
    selfPath: opts.selfPath,
    items,
  });
}

/**
 * Create Astro endpoint exports for a feed that serves all three formats
 * from a single [format].ts page file.
 *
 * Usage:
 *   export const { getStaticPaths, GET } = createFeedEndpoint({ ... });
 */
function isFeedFormat(value: unknown): value is FeedFormat {
  return FEED_FORMATS.some((format) => format === value);
}

interface FeedSourceCandidate {
  entries?: unknown;
  urlBuilder?: unknown;
}

interface FeedPropsCandidate {
  sources?: unknown;
}

function isFeedSource(value: FeedSourceCandidate | null): value is FeedSource {
  return (
    value !== null &&
    Object.prototype.toString.call(value) === "[object Object]" &&
    Array.isArray(value.entries) &&
    Object.prototype.toString.call(value.urlBuilder) === "[object Function]"
  );
}

function isFeedSources(value: unknown): value is Array<FeedSource> {
  return Array.isArray(value) && value.every(isFeedSource);
}

function isFeedProps(value: FeedPropsCandidate | null): value is FeedPropsCandidate {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function feedSourcesFromProps(value: APIContext["props"]): Array<FeedSource> | undefined {
  if (!isFeedProps(value)) {
    return undefined;
  }

  return isFeedSources(value.sources) ? value.sources : undefined;
}

export function createFeedEndpoint(config: FeedEndpointConfig) {
  // Register all format variants into the discovery registry.
  // Guard against duplicate registration on hot-reload re-evaluation.
  for (const format of FEED_FORMATS) {
    const href = config.selfPath(format);

    const entry: AlternateFeed = {
      type: FORMAT_MIME_TYPES[format],
      title: `${config.title} — ${FORMAT_LABELS[format]}`,
      href,
    };

    const existing = _feedRegistry.findIndex((f) => f.href === href);

    if (existing === -1) {
      _feedRegistry.push(entry);
    } else {
      _feedRegistry[existing] = entry;
    }
  }

  return {
    async getStaticPaths() {
      const sources = await config.getSources();
      const cacheKey = getContentCacheKey(sources.flatMap(({ entries }) => entries));

      return FEED_FORMATS.map((format) => ({
        params: { format },
        props: { sources },
        cacheKey: `${cacheKey}:${format}`,
      }));
    },
    async GET(context: APIContext): Promise<Response> {
      const format = context.params.format;

      if (!isFeedFormat(format)) {
        return new Response("Not found", { status: 404 });
      }

      const serializer = FEED_SERIALIZERS[format];
      const sources = feedSourcesFromProps(context.props);

      if (!sources) {
        return new Response("Internal Error", { status: 500 });
      }

      return buildFeedFromSources({
        context,
        sources,
        serializer,
        title: config.title,
        description: config.description,
        selfPath: config.selfPath(format),
      });
    },
  };
}
