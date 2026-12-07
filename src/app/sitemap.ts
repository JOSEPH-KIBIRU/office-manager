import type { MetadataRoute } from "next";
import { CANONICAL_ORIGIN } from "@/lib/seoMetadata";
import { SOLUTIONS } from "@/lib/solutions";
import { GUIDES } from "@/lib/guides";
import { INDUSTRIES } from "@/lib/industries";

/**
 * Canonical public sitemap. Only indexable HTML pages on the canonical host are
 * listed. Operational pages such as /status and the plain-text /llms.txt
 * resource are intentionally excluded.
 */
const STATIC_PAGES: MetadataRoute.Sitemap = [
  { url: "/", lastModified: "2026-12-07", changeFrequency: "weekly", priority: 1.0 },
  { url: "/solutions", lastModified: "2026-12-07", changeFrequency: "monthly", priority: 0.8 },
  { url: "/industries", lastModified: "2026-11-26", changeFrequency: "monthly", priority: 0.8 },
  { url: "/pricing", lastModified: "2026-11-26", changeFrequency: "monthly", priority: 0.8 },
  { url: "/security", lastModified: "2026-11-26", changeFrequency: "monthly", priority: 0.6 },
  { url: "/about", lastModified: "2026-11-26", changeFrequency: "monthly", priority: 0.5 },
  { url: "/templates", lastModified: "2026-11-26", changeFrequency: "monthly", priority: 0.6 },
  { url: "/resources", lastModified: "2026-11-26", changeFrequency: "weekly", priority: 0.7 },
  { url: "/cookie-policy", lastModified: "2026-11-26", changeFrequency: "yearly", priority: 0.2 },
  { url: "/terms", lastModified: "2026-09-29", changeFrequency: "yearly", priority: 0.2 },
  { url: "/privacy", lastModified: "2026-11-26", changeFrequency: "yearly", priority: 0.2 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = CANONICAL_ORIGIN.replace(/\/$/, "");
  const absolute = (path: string) => (path === "/" ? base : `${base}${path}`);

  const solutionPages: MetadataRoute.Sitemap = SOLUTIONS.map((solution) => ({
    url: absolute(`/solutions/${solution.slug}`),
    lastModified: "2026-12-07",
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const industryPages: MetadataRoute.Sitemap = INDUSTRIES.map((industry) => ({
    url: absolute(`/industries/${industry.slug}`),
    lastModified: "2026-11-26",
    changeFrequency: "monthly",
    priority: 0.7,
  }));

  const guidePages: MetadataRoute.Sitemap = GUIDES.map((guide) => ({
    url: absolute(`/resources/${guide.slug}`),
    lastModified: guide.updated,
    changeFrequency: "monthly",
    priority: 0.6,
  }));

  return [
    ...STATIC_PAGES.map((page) => ({ ...page, url: absolute(page.url) })),
    ...solutionPages,
    ...industryPages,
    ...guidePages,
  ];
}
