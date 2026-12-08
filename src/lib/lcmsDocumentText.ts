import "server-only";
import path from "node:path";
import { cx, secret, api } from "./convex";
import { privateUploadThingAclEnabled, signedUploadThingUrl } from "./uploadthingServer";
import { decryptToken } from "./email/crypto";
import { decryptUploadCipher } from "./uploadScan";

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_TEXT = 60_000;

export interface ReadableDocument {
  text: string;
  fileName: string;
  mimeType: string | null;
}

function extension(name: string) {
  const match = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return match?.[1] ?? "";
}

function isPdf(name: string, mime: string | null) {
  return mime === "application/pdf" || extension(name) === "pdf";
}

function isTextLike(name: string, mime: string | null) {
  const ext = extension(name);
  return (
    (mime?.startsWith("text/") ?? false) ||
    ["txt", "md", "markdown", "csv", "json", "xml"].includes(ext) ||
    ext === "html" ||
    ext === "htm"
  );
}

function cleanText(value: string) {
  return value
    .replace(/\r\n/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim()
    .slice(0, MAX_TEXT);
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: false,
    disableFontFace: true,
    verbosity: 0,
    standardFontDataUrl:
      path.join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts") + path.sep,
  } as never);
  const document = await task.promise;
  const pages: string[] = [];
  const pageCount = Math.min(document.numPages, 60);
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(
      content.items
        .filter((item): item is { str: string; transform: number[] } => "str" in item)
        .map((item) => item.str)
        .join(" ")
    );
  }
  return pages.join("\n\n");
}

/**
 * Read text from an LCMS document through the authenticated server path.
 * Respects document visibility (via lcms.getDocument), decryption metadata and
 * scan status. Only PDF and plain-text-like documents are supported.
 */
export async function readLcmsDocumentText(opts: {
  orgId: string;
  actorId: string;
  documentId: string;
}): Promise<ReadableDocument> {
  const document = (await cx().query(api.lcms.getDocument, {
    secret: secret(),
    orgId: opts.orgId as never,
    actorId: opts.actorId as never,
    id: opts.documentId as never,
  })) as any;
  if (!document) throw new Error("Document not found or you do not have access to it.");

  const files: any[] = Array.isArray(document.versions)
    ? document.versions.flatMap((version: any) => version.files ?? [])
    : [];
  const file =
    files.find((row) => isPdf(row.fileName ?? "", row.mimeType ?? null)) ??
    files.find((row) => isTextLike(row.fileName ?? "", row.mimeType ?? null));
  if (!file) {
    throw new Error(
      "Only PDF, TXT, Markdown, CSV, JSON or HTML documents can be read. Paste the policy text instead."
    );
  }

  const stored = (await cx().query(api.storage.getFileByKey, {
    secret: secret(),
    orgId: opts.orgId as never,
    key: file.fileKey,
  })) as {
    url: string;
    name: string | null;
    type: string | null;
    kind: string;
    encrypted: boolean;
    encKeyEnc: string | null;
    encIv: string | null;
    scanStatus: "pending" | "clean" | "infected" | "error" | null;
    scanReason: string | null;
  } | null;
  if (!stored || stored.kind !== "lcms") throw new Error("Document file not found.");
  if (stored.scanStatus === "infected") {
    throw new Error(stored.scanReason || "This document was blocked by the scanner.");
  }
  if (stored.scanStatus === "pending") throw new Error("This document is still being scanned.");
  if (stored.scanStatus === "error") {
    throw new Error(stored.scanReason || "This document could not be scanned.");
  }

  let target = stored.url;
  if (privateUploadThingAclEnabled()) target = await signedUploadThingUrl(file.fileKey);
  if (!target) throw new Error("Document file is unavailable.");

  const response = await fetch(target, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not download this document.");
  let bytes: Uint8Array = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error("Document is too large for AI import (15 MB maximum).");

  if (stored.encrypted) {
    if (!stored.encKeyEnc || !stored.encIv) throw new Error("Document decryption is not configured.");
    bytes = decryptUploadCipher(
      Buffer.from(bytes),
      decryptToken(stored.encKeyEnc),
      stored.encIv
    );
  }

  const mimeType = file.mimeType ?? stored.type ?? null;
  const fileName = file.fileName ?? stored.name ?? "document";
  let text: string;
  if (isPdf(fileName, mimeType)) {
    text = await pdfText(bytes);
  } else if (isTextLike(fileName, mimeType)) {
    text = Buffer.from(bytes).toString("utf8");
    if (extension(fileName) === "html" || extension(fileName) === "htm") {
      text = text.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<[^>]+>/g, " ");
    }
  } else {
    throw new Error(
      "Only PDF, TXT, Markdown, CSV, JSON or HTML documents can be read. Paste the policy text instead."
    );
  }

  const cleaned = cleanText(text);
  if (cleaned.length < 40) {
    throw new Error(
      "No readable text was found. Scanned or image-only PDFs need OCR; paste the text instead."
    );
  }
  return { text: cleaned, fileName, mimeType };
}
