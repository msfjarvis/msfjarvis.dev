export interface NowInlineToken {
  text: string;
  href?: string;
}

export interface NowSection {
  heading: string;
  paragraphs: Array<Array<NowInlineToken>>;
}

export interface ParsedNowPage {
  sections: Array<NowSection>;
  lastUpdated: string | undefined;
}

const LINK_PATTERN = /\[([^\]]+)\]\(([^)]+)\)/g;
const UPDATED_PATTERN = /<small>\s*Last updated:\s*([^<]+)<\/small>/i;

function tokenizeInline(line: string): Array<NowInlineToken> {
  const tokens: Array<NowInlineToken> = [];
  let cursor = 0;

  for (const match of line.matchAll(LINK_PATTERN)) {
    const start = match.index ?? 0;

    if (start > cursor) {
      tokens.push({ text: line.slice(cursor, start) });
    }

    const label = match[1];
    const href = match[2];

    if (label && href) {
      tokens.push({ text: label, href });
    }

    cursor = start + match[0].length;
  }

  if (cursor < line.length) {
    tokens.push({ text: line.slice(cursor) });
  }

  return tokens;
}

/** Parse src/pages/now.mdx frontmatter + level-2 sections without duplicating content. */
export function parseNowSource(source: string): ParsedNowPage {
  const body = source.replace(/^---[\s\S]*?---\s*/, "");
  const updatedMatch = body.match(UPDATED_PATTERN);
  const lastUpdated = updatedMatch?.[1]?.trim();
  const withoutStamp = body.replace(UPDATED_PATTERN, "").trim();

  const sections: Array<NowSection> = [];
  let currentHeading: string | undefined;
  let currentParagraphs: Array<Array<NowInlineToken>> = [];

  for (const rawBlock of withoutStamp.split(/\n{2,}/)) {
    const block = rawBlock.trim();

    if (!block) {
      continue;
    }

    if (block.startsWith("## ")) {
      if (currentHeading && currentParagraphs.length > 0) {
        sections.push({ heading: currentHeading, paragraphs: currentParagraphs });
      }

      currentHeading = block.slice(3).trim();
      currentParagraphs = [];

      continue;
    }

    if (!currentHeading) {
      continue;
    }

    const singleLine = block.replaceAll(/\s+/g, " ");
    currentParagraphs.push(tokenizeInline(singleLine));
  }

  if (currentHeading && currentParagraphs.length > 0) {
    sections.push({ heading: currentHeading, paragraphs: currentParagraphs });
  }

  return { sections, lastUpdated };
}
