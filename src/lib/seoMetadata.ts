import type { Metadata } from "next";

/** The one public host used for canonicals, social URLs and the sitemap. */
export const CANONICAL_ORIGIN = "https://officemanager.pigiecore.co.ke";

export const OG_IMAGE_PATH = "/opengraph-image.png";
export const OG_IMAGE_WIDTH = 1200;
export const OG_IMAGE_HEIGHT = 630;

/** Absolute canonical URL for a public route. */
export function canonicalUrl(path: string): string {
  const base = CANONICAL_ORIGIN.replace(/\/$/, "");
  if (!path || path === "/") return base;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${base}${clean.replace(/\/+$/, "")}`;
}

/** Keep meta descriptions within 155 characters without cutting a word. */
export function clampMetaDescription(value: string, max = 155): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  const slice = normalized.slice(0, max - 1);
  const lastSpace = slice.lastIndexOf(" ");
  return `${(lastSpace > 80 ? slice.slice(0, lastSpace) : slice).replace(/[.,;:\s]+$/, "")}…`;
}

interface PageSeo {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  imageAlt?: string;
  noIndex?: boolean;
  publishedTime?: string;
  modifiedTime?: string;
}

/**
 * One complete metadata object for a public page: self-referencing canonical,
 * Open Graph, Twitter card and robots policy.
 */
export function pageMetadata({
  title,
  description,
  path,
  type = "website",
  imageAlt = "Office Manager — payroll, compliance and office software for Kenyan SMEs",
  noIndex = false,
  publishedTime,
  modifiedTime,
}: PageSeo): Metadata {
  const url = canonicalUrl(path);
  const metaDescription = clampMetaDescription(description);
  const image = `${CANONICAL_ORIGIN}${OG_IMAGE_PATH}`;

  const openGraph: NonNullable<Metadata["openGraph"]> = {
    type,
    url,
    siteName: "Office Manager",
    title,
    description: metaDescription,
    locale: "en_KE",
    images: [
      {
        url: image,
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        alt: imageAlt,
      },
    ],
  } as NonNullable<Metadata["openGraph"]>;

  if (type === "article") {
    (openGraph as Record<string, unknown>).publishedTime = publishedTime ?? modifiedTime;
    (openGraph as Record<string, unknown>).modifiedTime = modifiedTime ?? publishedTime;
  }

  return {
    title,
    description: metaDescription,
    alternates: { canonical: url },
    openGraph,
    twitter: {
      card: "summary_large_image",
      title,
      description: metaDescription,
      images: [image],
    },
    robots: noIndex ? { index: false, follow: false } : { index: true, follow: true },
  };
}
