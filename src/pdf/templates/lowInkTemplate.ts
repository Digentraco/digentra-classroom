import { GeneratedResource } from "@/features/resource-generation/types";
import {
  PdfTemplateOptions,
  brandingCss,
  paperCss,
  renderCommonBody
} from "./templateUtils";

export function lowInkTemplate(
  resource: GeneratedResource,
  options: PdfTemplateOptions
): string {
  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        ${paperCss(options.paperSize)}
        ${brandingCss(options, true)}
        body {
          color: #000000;
          font-family: Georgia, "Times New Roman", serif;
          font-size: 12pt;
          line-height: 1.42;
          margin: 0;
        }
        header {
          border-bottom: 1px solid #000000;
          margin-bottom: 16pt;
          padding-bottom: 10pt;
        }
        h1 {
          font-size: 23pt;
          line-height: 1.1;
          margin: 0 0 5pt;
        }
        .subtitle {
          margin: 0 0 8pt;
        }
        .meta span {
          border: 1px solid #000000;
          display: inline-block;
          margin: 0 4pt 4pt 0;
          padding: 2pt 5pt;
        }
        section {
          margin: 0 0 14pt;
        }
        h2 {
          border-bottom: 1px solid #000000;
          font-size: 14pt;
          margin: 0 0 7pt;
          padding-bottom: 3pt;
        }
        p {
          margin: 0 0 8pt;
        }
        li {
          margin-bottom: 6pt;
        }
        .options {
          list-style-type: upper-alpha;
        }
        .answer-line {
          border-bottom: 1px solid #000000;
          height: 18pt;
          margin-top: 10pt;
        }
        .vocab-item {
          border-bottom: 1px solid #000000;
          margin-bottom: 6pt;
          padding-bottom: 5pt;
        }
        .vocab-item span {
          display: block;
        }
        .answer-key {
          break-before: page;
          page-break-before: always;
        }
        footer {
          border-top: 1px solid #000000;
          font-size: 9pt;
          margin-top: 18pt;
          padding-top: 6pt;
        }
      </style>
    </head>
    <body>${renderCommonBody(resource, options)}</body>
  </html>`;
}
