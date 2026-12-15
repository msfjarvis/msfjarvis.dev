import { load } from "js-yaml";
import { z } from "astro/zod";
import type { CmsValue } from "./open-library-book-import.ts";

/**
 * The `reel-mdx` custom format used by the games collection.
 *
 * The CMS edits a structured `frames` list. Each frame stores a public image
 * URL instead of an Astro asset import.
 */

export interface ReelFrame {
  src: string;
  alt: string;
  title: string;
  caption: string;
}

export interface ReelEntry {
  title: string;
  date: string;
  cover: string;
  subtitle?: string;
  frames: Array<ReelFrame>;
}

const FRONTMATTER_PATTERN = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/;

const FIELD_ORDER = ["title", "date", "cover", "subtitle"] as const satisfies ReadonlyArray<
  keyof Omit<ReelEntry, "frames">
>;

const cmsValueSchema: z.ZodType<CmsValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.undefined(),
    z.array(cmsValueSchema),
    z.record(z.string(), cmsValueSchema),
  ]),
);

const cmsDataSchema = z.record(z.string(), cmsValueSchema);

const FRAME_IMPORT = 'import Frame from "@components/Frame.astro";';

/** Parse a reel MDX file into the flat object the CMS fields bind to. */
export function parseReelMdx(text: string): ReelEntry {
  const match = text.match(FRONTMATTER_PATTERN);
  const frontmatter = match?.[1] ?? "";
  const body = match?.[2] ?? text;
  const data = cmsDataSchema.parse(load(frontmatter) ?? {});

  const frames = extractFrames(body).map((attributes) => {
    const parsed = parseAttributes(attributes);

    return {
      src: resolveValue(parsed.get("image") ?? ""),
      alt: resolveValue(parsed.get("alt") ?? ""),
      title: resolveValue(parsed.get("title") ?? ""),
      caption: resolveValue(parsed.get("caption") ?? ""),
    };
  });

  const entry: ReelEntry = {
    title: frontmatterString(data.title),
    date: frontmatterString(data.date),
    cover: frontmatterString(data.cover),
    frames,
  };

  const subtitle = frontmatterString(data.subtitle);

  if (subtitle) {
    entry.subtitle = subtitle;
  }

  return entry;
}

/** Serialize the CMS fields as frontmatter and JSX frames with remote images. */
export function formatReelMdx(entry: ReelEntry): string {
  const { frames = [], ...front } = entry;

  const frameBlock = frames
    .map((frame, index) => {
      return [
        "<Frame",
        `  image={${JSON.stringify(frame.src)}}`,
        `  title={${JSON.stringify(frame.title)}}`,
        `  caption={${JSON.stringify(frame.caption)}}`,
        `  alt={${JSON.stringify(frame.alt)}}`,
        ...(index === 0 ? ["  priority"] : []),
        "/>",
      ].join("\n");
    })
    .join("\n\n");

  const body = [FRAME_IMPORT, frameBlock].filter(Boolean).join("\n\n");

  return `---\n${serializeFrontmatter(front)}\n---\n\n${body}\n`;
}

function serializeFrontmatter(front: Omit<ReelEntry, "frames">): string {
  const keys = FIELD_ORDER.filter((key) => front[key] !== undefined);

  return keys.map((key) => `${key}: ${yamlValue(front[key])}`).join("\n");
}

function yamlValue(value: CmsValue | undefined): string {
  return JSON.stringify(value) ?? "null";
}

function frontmatterString(value: CmsValue | undefined): string {
  const parsed = z.string().safeParse(value);

  return parsed.success ? parsed.data : "";
}

/** Collect the raw attribute text of every `<Frame … />` in the body. */
function extractFrames(body: string): Array<string> {
  const frames: Array<string> = [];
  const opener = /<Frame\b/g;
  let match: RegExpExecArray | null;

  while ((match = opener.exec(body)) !== null) {
    const start = match.index + match[0].length;
    const end = findSelfClosingEnd(body, start);

    if (end === -1) {
      break;
    }

    frames.push(body.slice(start, end));
    opener.lastIndex = end + 2;
  }

  return frames;
}

function findSelfClosingEnd(source: string, start: number): number {
  let inString = false;
  let escaped = false;
  let braces = 0;

  for (let i = start; i < source.length; i++) {
    const char = source[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      braces++;
    } else if (char === "}") {
      braces = Math.max(0, braces - 1);
    } else if (char === "/" && source[i + 1] === ">") {
      return i;
    }
  }

  return -1;
}

/** Read `name=value` pairs, tolerating `{…}` expressions and quoted strings. */
function parseAttributes(source: string): Map<string, string> {
  const attributes = new Map<string, string>();
  let i = 0;

  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i])) {
      i++;
    }

    const nameStart = i;

    while (i < source.length && /[\w$-]/.test(source[i])) {
      i++;
    }

    const name = source.slice(nameStart, i);

    if (!name) {
      i++;
      continue;
    }

    while (i < source.length && /\s/.test(source[i])) {
      i++;
    }

    if (source[i] !== "=") {
      attributes.set(name, "");
      continue;
    }

    i++;

    while (i < source.length && /\s/.test(source[i])) {
      i++;
    }

    const char = source[i];

    if (char === "{") {
      const end = findBraceEnd(source, i);
      attributes.set(name, source.slice(i + 1, end).trim());
      i = end + 1;
    } else if (char === '"' || char === "'") {
      const end = source.indexOf(char, i + 1);
      attributes.set(name, source.slice(i + 1, end === -1 ? source.length : end));
      i = end === -1 ? source.length : end + 1;
    } else {
      const start = i;

      while (i < source.length && !/\s/.test(source[i])) {
        i++;
      }

      attributes.set(name, source.slice(start, i));
    }
  }

  return attributes;
}

function findBraceEnd(source: string, start: number): number {
  let inString = false;
  let escaped = false;
  let depth = 0;

  for (let i = start; i < source.length; i++) {
    const char = source[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      depth++;
    } else if (char === "}") {
      depth--;

      if (depth === 0) {
        return i;
      }
    }
  }

  return source.length;
}

/** Unwrap a `{…}` JSX expression down to its string value. */
function resolveValue(value: string): string {
  const trimmed = value.trim();

  if (trimmed.startsWith('"')) {
    try {
      return z.string().parse(JSON.parse(trimmed));
    } catch {
      return trimmed;
    }
  }

  if (trimmed.startsWith("'")) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}
