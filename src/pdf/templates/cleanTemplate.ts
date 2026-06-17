import { GeneratedResource } from "@/features/resource-generation/types";
import {
  PdfTemplateOptions,
  brandingCss,
  paperCss,
  renderCommonBody
} from "./templateUtils";

export function cleanTemplate(
  resource: GeneratedResource,
  options: PdfTemplateOptions
): string {
  const headingColor =
    options.exportPolicy?.forceSchoolBranding && options.branding
      ? options.branding.primaryColor
      : "#172026";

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
          font-size: 12pt;
          line-height: 1.45;
          margin: 0;
        }
        header {
          border-bottom: 1px solid #cfd9df;
          margin-bottom: 18pt;
          padding-bottom: 12pt;
        }
        h1 {
          color: ${headingColor};
          font-size: 24pt;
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
          border: 1px solid #cfd9df;
          border-radius: 5pt;
          padding: 3pt 6pt;
        }
        section {
          margin: 0 0 16pt;
        }
        h2 {
          border-bottom: 1px solid #e2e8ec;
          font-size: 15pt;
          margin: 0 0 8pt;
          padding-bottom: 4pt;
        }
        p {
          margin: 0 0 8pt;
        }
        li {
          margin-bottom: 7pt;
        }
        .questions > li {
          padding-bottom: 4pt;
        }
        .options {
          list-style-type: upper-alpha;
          margin-top: 4pt;
        }
        .answer-line {
          border-bottom: 1px solid #b8c6cf;
          height: 18pt;
          margin-top: 10pt;
        }
        .vocabulary {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8pt;
        }
        .vocab-item {
          border: 1px solid #dbe3e8;
          border-radius: 5pt;
          padding: 7pt;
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
          border-top: 1px solid #e2e8ec;
          color: #5d6b76;
          font-size: 9pt;
          margin-top: 20pt;
          padding-top: 8pt;
        }
      </style>
    </head>
    <body>${renderCommonBody(resource, options)}</body>
  </html>`;
}
