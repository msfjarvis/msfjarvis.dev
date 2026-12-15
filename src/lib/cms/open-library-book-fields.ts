import type { OpenLibraryBook } from "../open-library-lookup";

/**
 * The persisted CMS fields filled by an Open Library import. Keeping this list
 * beside the CMS field definitions prevents the importer from writing an
 * undeclared frontmatter property.
 */
export const openLibraryBookMetadataFieldNames = [
  "bookTitle",
  "bookAuthors",
  "bookCover",
  "bookCoverAlt",
  "bookSeries",
  "bookSeriesNumber",
  "bookPublishedYear",
] as const satisfies ReadonlyArray<keyof OpenLibraryBook>;

export const openLibraryBookMetadataFields = [
  {
    label: "Authors",
    name: "bookAuthors",
    widget: "list",
    required: false,
  },
  {
    label: "Cover",
    name: "bookCover",
    widget: "image",
    choose_url: true,
    pattern: [String.raw`^(?:$|https://[^\s]+)$`, "Use an https URL"],
    required: false,
  },
  {
    label: "Cover alt text",
    name: "bookCoverAlt",
    widget: "string",
    required: false,
  },
  {
    label: "Series",
    name: "bookSeries",
    widget: "string",
    required: false,
  },
  {
    label: "Series number",
    name: "bookSeriesNumber",
    widget: "string",
    required: false,
  },
  {
    label: "Published year",
    name: "bookPublishedYear",
    widget: "number",
    required: false,
  },
] as const;
