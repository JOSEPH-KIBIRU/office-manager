import type { Metadata } from "next";
import type { Guide } from "./guides";
import { pageMetadata } from "./seoMetadata";

/** Shared metadata for a static guide page. */
export function guideMetadata(guide: Guide): Metadata {
  return pageMetadata({
    title: `${guide.title} | Office Manager`,
    description: guide.description,
    path: `/resources/${guide.slug}`,
    type: "article",
    imageAlt: guide.title,
    publishedTime: guide.updated,
    modifiedTime: guide.updated,
  });
}
