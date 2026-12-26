/**
 * Extract plain-text lead paragraphs from raw Markdown/MDX entry bodies.
 * Strips imports, fenced code blocks, JSX blocks, headings, images, and inline syntax.
 */
export function extractLeadParagraphs(
  body: string | undefined,
  maxParagraphs: number,
  maxCharsPerParagraph: number,
): Array<string> {
  if (!body) {
    return [];
  }

  const cleaned = body
    .replaceAll(/```[\s\S]*?```/g, "")
    .replaceAll(/<Gallery[\s\S]*?<\/Gallery>/g, "")
    .replaceAll(/<VideoRow[\s\S]*?<\/VideoRow>/g, "")
    .replaceAll(/<[A-Z][A-Za-z0-9]*[\s\S]*?\/>/g, "")
    .replaceAll(/<[^>]+>/g, "");

  const paragraphs: Array<string> = [];

  for (const rawBlock of cleaned.split(/\n{2,}/)) {
    const trimmed = rawBlock.trim();

    if (
      !trimmed ||
      trimmed.startsWith("import ") ||
      trimmed.startsWith("export ") ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("![") ||
      trimmed.startsWith(">") ||
      trimmed.startsWith("- ") ||
      trimmed.startsWith("* ") ||
      trimmed.startsWith("|")
    ) {
      continue;
    }

    const plain = trimmed
      .replaceAll(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replaceAll(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replaceAll(/`([^`]+)`/g, "$1")
      .replaceAll(/\*\*([^*]+)\*\*/g, "$1")
      .replaceAll(/__([^_]+)__/g, "$1")
      .replaceAll(/(^|\s)_([^_]+)_(\s|[.,!?;:]|$)/g, "$1$2$3")
      .replaceAll(/(^|\s)\*([^*]+)\*(\s|[.,!?;:]|$)/g, "$1$2$3")
      .replaceAll(/\s+/g, " ")
      .trim();

    if (!plain) {
      continue;
    }

    const clipped =
      plain.length > maxCharsPerParagraph
        ? `${plain.slice(0, maxCharsPerParagraph).replace(/\s+\S*$/, "")}…`
        : plain;

    paragraphs.push(clipped);

    if (paragraphs.length >= maxParagraphs) {
      break;
    }
  }

  return paragraphs;
}
