import { z } from "astro/zod";

export const nowEntrySchema = z.object({
  section: z.string().min(1),
  text: z.string(),
  updated: z
    .iso
    .date()
    .optional(),
});

export const nowFileSchema = z.array(nowEntrySchema);

interface NowCollectionEntry {
  data: z.infer<typeof nowEntrySchema>;
  rendered?: { html: string };
}

export interface NowContent {
  sections: Array<{ heading: string; html: string }>;
  updated: { iso: string; display: string } | undefined;
}

const DISPLAYED_SECTION_ORDER: ReadonlyArray<string> = ["work", "personal"];

const nowDateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function sectionRank(section: string): number {
  return DISPLAYED_SECTION_ORDER.indexOf(section.trim().toLowerCase());
}

export function getNowContent(entries: Array<NowCollectionEntry>): NowContent {
  const displayed = entries
    .filter((entry) => sectionRank(entry.data.section) !== -1)
    .toSorted((left, right) => sectionRank(left.data.section) - sectionRank(right.data.section));

  const sections = displayed.flatMap((entry) => {
    const html = entry.rendered?.html.trim() ?? "";

    return html ? [{ heading: entry.data.section, html }] : [];
  });

  const latestIso = displayed
    .flatMap((entry) => (entry.data.updated ? [entry.data.updated] : []))
    .toSorted()
    .at(-1);

  return {
    sections,
    updated: latestIso
      ? {
          iso: latestIso,
          display: nowDateFormatter.format(new Date(`${latestIso}T00:00:00Z`)),
        }
      : undefined,
  };
}
