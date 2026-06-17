import { GeneratedResource } from "@/features/resource-generation/types";
import {
  PdfTemplateOptions,
  brandingCss,
  paperCss,
  renderCommonBody
} from "./templateUtils";

export function kidFriendlyTemplate(
  resource: GeneratedResource,
  options: PdfTemplateOptions
): string {
  const primary = options.branding?.primaryColor ?? "#0d5d5a";
  const secondary = options.branding?.secondaryColor ?? "#b8d8d6";
  const accent = options.branding?.accentColor ?? "#f3b449";

  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        ${paperCss(options.paperSize)}
        ${brandingCss(options)}
        body {
          color: #172026;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 12.5pt;
          line-height: 1.5;
          margin: 0;
        }
        header {
          border: 2px solid ${secondary};
          border-radius: 9pt;
          margin-bottom: 18pt;
          padding: 14pt;
        }
        h1 {
          color: ${primary};
          font-size: 25pt;
          line-height: 1.1;
          margin: 0 0 6pt;
        }
        .subtitle {
          color: #5d6b76;
          margin: 0 0 10pt;
        }
        .meta {
          display: flex;
          flex-wrap: wrap;
          gap: 6pt;
        }
        .meta span {
          border: 1px solid ${secondary};
          border-radius: 6pt;
          padding: 3pt 7pt;
        }
        section {
          border: 1px solid #dbe3e8;
          border-radius: 8pt;
          margin: 0 0 14pt;
          padding: 10pt;
        }
        h2 {
          font-size: 15.5pt;
          margin: 0 0 8pt;
        }
        p {
          margin: 0 0 8pt;
        }
        li {
          margin-bottom: 7pt;
        }
        .options {
          list-style-type: upper-alpha;
        }
        .answer-line {
          border-bottom: 1px dashed #7d8b95;
          height: 20pt;
          margin-top: 10pt;
        }
        .vocab-item {
          border-left: 4pt solid ${accent};
          margin-bottom: 7pt;
          padding-left: 8pt;
        }
        .vocab-item span {
          display: block;
          margin-top: 2pt;
        }
        .answer-key {
          break-before: page;
          page-break-before: always;
        }
        footer {
          color: #5d6b76;
          font-size: 9pt;
          margin-top: 18pt;
        }
      </style>
    </head>
    <body>${renderCommonBody(resource, options)}</body>
  </html>`;
}
