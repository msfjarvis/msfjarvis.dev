import { createOpenLibraryBookField } from "../lib/cms/open-library-book-field";
import type { CmsReactRuntime } from "../lib/cms/open-library-book-field";
import { openLibraryBookMetadataFields } from "../lib/cms/open-library-book-fields";
import { applyImportedBook, isImportedBook } from "../lib/cms/open-library-book-import";
import type { CmsData, CmsValue } from "../lib/cms/open-library-book-import";
import { formatReelMdx, parseReelMdx } from "../lib/cms/reel-format";
import { MEDIA_BASE_URL } from "../lib/media";
import { deriveWeeknoteMetadata } from "../lib/weeknote-metadata";
import CMS from "@sveltia/cms";
import type { CmsConfig } from "@sveltia/cms";
import { z } from "astro/zod";

declare global {
  interface Window {
    createClass: CmsReactRuntime["createClass"];
    h: CmsReactRuntime["h"];
  }
}

// ─── Tombstone hook ───────────────────────────────────────────────────────

const TOMBSTONE_COLLECTIONS = new Set(["posts", "notes", "weeknotes"]);

function normalizeBlogEntryForSave(entry: { collection: string; data: CmsData }): typeof entry {
  const data = structuredClone(entry.data ?? {});

  if (TOMBSTONE_COLLECTIONS.has(entry.collection) && !data.deleted) {
    data.deleted = false;
  }

  return { ...entry, data };
}

function expandImportedBook(data: CmsData): CmsData {
  const { bookImport, ...bookData } = data;

  return isImportedBook(bookImport) ? applyImportedBook(data, bookImport) : bookData;
}

function presentTimestamp(value: CmsValue | undefined): string | undefined {
  const parsed = z.string().safeParse(value);

  return parsed.success && parsed.data.trim() ? parsed.data : undefined;
}

function normalizeBookForSave(data: CmsData): CmsData {
  const normalized = structuredClone(data);

  if (normalized.bookAuthors === undefined) {
    normalized.bookAuthors = [];
  }

  const finishedAt = presentTimestamp(normalized.readingFinishedAt);
  const stoppedAt = presentTimestamp(normalized.readingStoppedAt);

  if (finishedAt && stoppedAt) {
    throw new Error("A book cannot be both finished and stopped.");
  }

  const lastReadAt = finishedAt ?? stoppedAt ?? presentTimestamp(normalized.readingStartedAt);

  if (lastReadAt) {
    normalized.readingLastReadAt = lastReadAt;
  }

  return normalized;
}

CMS.registerEventListener({
  name: "preSave",
  handler: ({ entry }) => {
    const plain = entry.toJS();

    const data =
      plain.collection === "books"
        ? normalizeBookForSave(expandImportedBook(plain.data))
        : plain.data;

    if (plain.collection === "books" && !plain.path && !String(data.bookTitle ?? "").trim()) {
      throw new Error("New books require a title.");
    }

    const normalized = normalizeBlogEntryForSave({
      collection: plain.collection,
      data,
    });

    return entry.update("data", () => normalized.data);
  },
});

const cmsReact: CmsReactRuntime = { createClass: window.createClass, h: window.h };

CMS.registerFieldType("open-library-book", createOpenLibraryBookField(cmsReact));

// ─── Reel format ──────────────────────────────────────────────────────────

// The games collection edits a structured list of frames and their image URLs.
CMS.registerCustomFormat("reel-mdx", "mdx", {
  fromFile: parseReelMdx,
  toFile: formatReelMdx,
});

// ─── CMS configuration ────────────────────────────────────────────────────

// Sveltia has no ISO-week template tag. Calculate the configured default at
// load time instead, matching the CLI's canonical weeknote naming scheme.
const newWeeknote = deriveWeeknoteMetadata(new Date());

const r2AccountId = z
  .string()
  .optional()
  .parse(import.meta.env.PUBLIC_R2_ACCOUNT_ID);

const r2AccessKeyId = z
  .string()
  .optional()
  .parse(import.meta.env.PUBLIC_R2_ACCESS_KEY_ID);

// Only public identifiers are bundled. Sveltia asks editors for the secret key.
const r2Library =
  r2AccountId && r2AccessKeyId
    ? {
        account_id: r2AccountId,
        access_key_id: r2AccessKeyId,
        bucket:
          z
            .string()
            .optional()
            .parse(import.meta.env.PUBLIC_R2_BUCKET) || "blog-images",
        default: true,
        prefix: "content/",
        public_url: MEDIA_BASE_URL,
      }
    : false;

const imageSizeHint = 'For a smaller standalone image, start the image Title with "[small]".';

const config: CmsConfig = {
  load_config_file: false,
  output: {
    omit_empty_optional_fields: true,
    yaml: { quote: "double" },
  },
  backend: {
    name: "github",
    repo: "msfjarvis/msfjarvis.dev",
    base_url: "https://sveltia-cms-auth.tiger-shark.workers.dev/",
    skip_ci: true,
  },
  field_defaults: {
    // The built-in Image tool's Title field is stored as a Markdown image title.
    richtext: { captioned_images: false },
  },
  media_libraries: {
    default: false,
    all: {
      transformations: {
        raster_image: { format: "webp", quality: 85 },
        svg: { optimize: true },
      },
    },
    cloudflare_r2: r2Library,
  },
  collections: [
    {
      name: "now",
      label: "Now",
      file: "src/data/now.json",
      identifier_field: "section",
      editor: { preview: false },
      fields: [
        { label: "Section", name: "section", widget: "string" },
        {
          label: "Updated",
          name: "updated",
          widget: "datetime",
          format: "YYYY-MM-DD",
          date_format: "YYYY-MM-DD",
          time_format: false,
          default: "{{now}}",
          picker_utc: false,
          required: false,
        },
        {
          label: "Text",
          name: "text",
          widget: "markdown",
          minimal: true,
          buttons: ["bold", "italic", "code", "link"],
          editor_components: [],
          modes: ["raw", "rich_text"],
        },
      ],
    },
    {
      name: "posts",
      label: "Posts",
      folder: "src/content/posts",
      format: "yaml-frontmatter",
      extension: "mdx",
      create: true,
      path: "{{slug}}/index",
      slug: "{{slug}}",
      editor: { preview: true },
      fields: [
        { label: "Title", name: "title", widget: "string" },
        {
          label: "Date",
          name: "date",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          default: "{{now}}",
          picker_utc: false,
        },
        {
          label: "Last modified",
          name: "lastmod",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          default: "{{now}}",
          picker_utc: false,
          required: false,
        },
        {
          label: "Summary",
          name: "summary",
          widget: "string",
          required: false,
        },
        { label: "Tags", name: "tags", widget: "list", required: false },
        {
          label: "Draft",
          name: "draft",
          widget: "boolean",
          required: false,
        },
        {
          label: "Deleted",
          name: "deleted",
          widget: "boolean",
          required: false,
        },
        {
          label: "Body",
          name: "body",
          widget: "markdown",
          hint: imageSizeHint,
          editor_components: ["code-block", "image"],
          modes: ["raw", "rich_text"],
        },
      ],
    },
    {
      name: "notes",
      label: "Notes",
      folder: "src/content/notes",
      format: "yaml-frontmatter",
      extension: "mdx",
      create: true,
      path: "{{slug}}/index",
      slug: "{{slug}}",
      editor: { preview: false },
      fields: [
        { label: "Title", name: "title", widget: "string" },
        {
          label: "Date",
          name: "date",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          default: "{{now}}",
          picker_utc: false,
        },
        {
          label: "Last modified",
          name: "lastmod",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          default: "{{now}}",
          picker_utc: false,
          required: false,
        },
        { label: "Tags", name: "tags", widget: "list", required: false },
        {
          label: "Draft",
          name: "draft",
          widget: "boolean",
          required: false,
        },
        {
          label: "Deleted",
          name: "deleted",
          widget: "boolean",
          required: false,
        },
        {
          label: "Body",
          name: "body",
          widget: "markdown",
          hint: imageSizeHint,
          modes: ["raw", "rich_text"],
        },
      ],
    },
    {
      name: "books",
      label: "Books",
      folder: "src/content/books",
      format: "yaml-frontmatter",
      extension: "mdx",
      create: true,
      path: "{{slug}}/index",
      // The importer stores its result as an object. Declare the nested
      // title field below so Sveltia can validate this slug template.
      slug: "{{bookImport.bookTitle}}",
      summary: "{{bookTitle}} — {{readingShelf}}",
      sortable_fields: {
        fields: ["readingLastReadAt"],
        default: { field: "readingLastReadAt", direction: "descending" },
      },
      editor: { preview: false },
      fields: [
        {
          label: "Import from Open Library",
          name: "bookImport",
          widget: "open-library-book",
          required: false,
          fields: [{ name: "bookTitle", widget: "string" }],
        },
        {
          label: "Title",
          name: "bookTitle",
          widget: "string",
          required: false,
        },
        ...openLibraryBookMetadataFields,
        {
          label: "Reading shelf",
          name: "readingShelf",
          widget: "select",
          default: "reading",
          options: ["read", "reading", "stopped-reading"],
        },
        {
          label: "Started reading",
          name: "readingStartedAt",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          picker_utc: true,
          required: false,
        },
        {
          label: "Finished reading",
          name: "readingFinishedAt",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          picker_utc: true,
          required: false,
        },
        {
          label: "Stopped reading",
          name: "readingStoppedAt",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          picker_utc: true,
          required: false,
        },
        {
          label: "Last read",
          name: "readingLastReadAt",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          picker_utc: true,
          required: false,
        },
        {
          label: "Body",
          name: "body",
          widget: "markdown",
          hint: imageSizeHint,
          modes: ["raw", "rich_text"],
          required: false,
        },
      ],
    },
    {
      name: "pages",
      label: "Pages",
      folder: "src/pages",
      format: "yaml-frontmatter",
      extension: "mdx",
      create: false,
      fields: [
        {
          name: "layout",
          widget: "hidden",
          default: "../layouts/BaseLayout.astro",
        },
        { label: "Title", name: "title", widget: "string" },
        { label: "Description", name: "description", widget: "string" },
        {
          label: "Body",
          name: "body",
          widget: "markdown",
          hint: imageSizeHint,
          modes: ["raw", "rich_text"],
        },
      ],
    },
    {
      name: "weeknotes",
      label: "Weeknotes",
      folder: "src/content/weeknotes",
      format: "yaml-frontmatter",
      extension: "mdx",
      create: true,
      path: "{{slug}}/index",
      slug: newWeeknote.slug,
      editor: { preview: true },
      fields: [
        {
          label: "Title",
          name: "title",
          widget: "string",
          default: newWeeknote.title,
        },
        {
          label: "Date",
          name: "date",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          default: "{{now}}",
          picker_utc: false,
        },
        {
          label: "Last modified",
          name: "lastmod",
          widget: "datetime",
          format: "YYYY-MM-DDTHH:mm:ssZ",
          default: "{{now}}",
          picker_utc: false,
          required: false,
        },
        {
          label: "Summary",
          name: "summary",
          widget: "string",
          required: false,
        },
        { label: "Tags", name: "tags", widget: "list", required: false },
        {
          label: "Draft",
          name: "draft",
          widget: "boolean",
          required: false,
        },
        {
          label: "Deleted",
          name: "deleted",
          widget: "boolean",
          required: false,
        },
        {
          label: "Body",
          name: "body",
          widget: "markdown",
          hint: imageSizeHint,
          editor_components: ["code-block", "image"],
          modes: ["raw", "rich_text"],
        },
      ],
    },
    {
      name: "games",
      label: "Games",
      folder: "src/content/games",
      format: "reel-mdx",
      create: true,
      path: "{{slug}}/index",
      slug: "{{slug}}",
      editor: { preview: false },
      fields: [
        { label: "Title", name: "title", widget: "string" },
        {
          label: "Date",
          name: "date",
          widget: "datetime",
          format: "YYYY-MM-DD",
          date_format: "YYYY-MM-DD",
          time_format: false,
          picker_utc: false,
        },
        { label: "Cover", name: "cover", widget: "image" },
        {
          label: "Subtitle",
          name: "subtitle",
          widget: "string",
          required: false,
        },
        {
          label: "Frames",
          name: "frames",
          widget: "list",
          summary: "{{title}}",
          fields: [
            { label: "Image", name: "src", widget: "image" },
            { label: "Alt text", name: "alt", widget: "text" },
            { label: "Title", name: "title", widget: "string" },
            {
              label: "Caption",
              name: "caption",
              widget: "text",
              required: false,
            },
          ],
        },
      ],
    },
  ],
};

await CMS.init({ config });
