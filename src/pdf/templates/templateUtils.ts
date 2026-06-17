import { GeneratedResource } from "@/features/resource-generation/types";
import {
  SchoolBranding,
  TenantExportPolicy
} from "@/features/enterprise/types";

export type PaperSize = "letter" | "a4";

export interface PdfTemplateOptions {
  paperSize: PaperSize;
  branding?: SchoolBranding;
  exportPolicy?: TenantExportPolicy;
}

export function escapeHtml(value = ""): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function initialsFor(name: string): string {
  const initials = name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return initials || "DC";
}

function shouldRenderBranding(options: PdfTemplateOptions): boolean {
  return Boolean(options.branding && (options.exportPolicy?.forceSchoolBranding ?? true));
}

function renderBrandHeader(options: PdfTemplateOptions): string {
  if (!shouldRenderBranding(options) || !options.branding) {
    return "";
  }

  const { branding, exportPolicy } = options;
  const logo = branding.logoUrl
    ? `<img src="${escapeHtml(branding.logoUrl)}" alt="${escapeHtml(branding.displayName)} logo" />`
    : escapeHtml(initialsFor(branding.displayName));

  return `
    <div class="school-brand">
      <div class="brand-logo">${logo}</div>
      <div class="brand-copy">
        <strong>${escapeHtml(branding.displayName)}</strong>
        ${
          exportPolicy?.watermarkLabel
            ? `<span>${escapeHtml(exportPolicy.watermarkLabel)}</span>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderFooter(resource: GeneratedResource, options: PdfTemplateOptions): string {
  const notes: string[] = [];

  if (options.exportPolicy?.includeTeacherReviewNote ?? true) {
    notes.push(resource.teacherNote ?? "Teacher note: Please review before classroom use.");
  }

  if ((options.exportPolicy?.includeFooterNote ?? true) && options.branding?.footerNote) {
    notes.push(options.branding.footerNote);
  }

  if (!notes.length) {
    return "";
  }

  return `<footer>${notes.map((note) => `<p>${escapeHtml(note)}</p>`).join("")}</footer>`;
}

export function renderCommonBody(
  resource: GeneratedResource,
  options: PdfTemplateOptions
): string {
  const sections = resource.sections
    .map(
      (section) => `
      <section>
        <h2>${escapeHtml(section.heading)}</h2>
        ${section.body ? `<p>${escapeHtml(section.body)}</p>` : ""}
        ${
          section.items?.length
            ? `<ul>${section.items
                .map((item) => `<li>${escapeHtml(item)}</li>`)
                .join("")}</ul>`
            : ""
        }
      </section>`
    )
    .join("");

  const vocabulary = resource.vocabulary?.length
    ? `<section>
        <h2>Vocabulary</h2>
        <div class="vocabulary">
          ${resource.vocabulary
            .map(
              (item) => `
              <div class="vocab-item">
                <strong>${escapeHtml(item.term)}</strong>
                <span>${escapeHtml(item.definition)}</span>
              </div>`
            )
            .join("")}
        </div>
      </section>`
    : "";

  const questions = resource.questions?.length
    ? `<section>
        <h2>Questions</h2>
        <ol class="questions">
          ${resource.questions
            .map(
              (question) => `
              <li>
                <p>${escapeHtml(question.question)}</p>
                ${
                  question.options?.length
                    ? `<ul class="options">${question.options
                        .map((option) => `<li>${escapeHtml(option)}</li>`)
                        .join("")}</ul>`
                    : `<div class="answer-line"></div>`
                }
              </li>`
            )
            .join("")}
        </ol>
      </section>`
    : "";

  const answerKey = resource.answerKey?.length
    ? `<section class="answer-key">
        <h1>Answer Key</h1>
        <ol>
          ${resource.answerKey
            .map(
              (item) => `
              <li>
                <strong>${escapeHtml(item.answer)}</strong>
                ${item.explanation ? `<p>${escapeHtml(item.explanation)}</p>` : ""}
              </li>`
            )
            .join("")}
        </ol>
      </section>`
    : "";

  return `
    <header>
      ${renderBrandHeader(options)}
      <h1>${escapeHtml(resource.title)}</h1>
      ${resource.subtitle ? `<p class="subtitle">${escapeHtml(resource.subtitle)}</p>` : ""}
      <div class="meta">
        <span>${escapeHtml(resource.gradeLevel)}</span>
        <span>${escapeHtml(resource.subject)}</span>
        <span>${escapeHtml(resource.resourceType)}</span>
      </div>
    </header>
    ${
      resource.studentInstructions
        ? `<section>
            <h2>Student Instructions</h2>
            <p>${escapeHtml(resource.studentInstructions)}</p>
          </section>`
        : ""
    }
    ${sections}
    ${vocabulary}
    ${questions}
    ${answerKey}
    ${renderFooter(resource, options)}
  `;
}

export function paperCss(paperSize: PaperSize): string {
  return `@page { size: ${paperSize === "a4" ? "A4" : "Letter"}; margin: 0.55in; }`;
}

export function brandingCss(options: PdfTemplateOptions, lowInk = false): string {
  const primary = lowInk ? "#000000" : options.branding?.primaryColor ?? "#167c7a";
  const border = lowInk ? "#000000" : options.branding?.secondaryColor ?? "#cfd9df";
  const accent = lowInk ? "#000000" : options.branding?.accentColor ?? "#f3b449";

  return `
    .school-brand {
      align-items: center;
      border: 1px solid ${border};
      border-radius: 6pt;
      display: flex;
      gap: 8pt;
      margin-bottom: 12pt;
      padding: 8pt;
    }
    .brand-logo {
      align-items: center;
      background: ${primary};
      color: #ffffff;
      display: flex;
      flex: 0 0 30pt;
      font-size: 10pt;
      font-weight: 800;
      height: 30pt;
      justify-content: center;
      overflow: hidden;
      width: 30pt;
    }
    .brand-logo img {
      height: 100%;
      object-fit: contain;
      width: 100%;
    }
    .brand-copy {
      display: flex;
      flex-direction: column;
      gap: 2pt;
    }
    .brand-copy strong {
      color: ${lowInk ? "#000000" : primary};
      font-size: 11pt;
    }
    .brand-copy span {
      color: ${lowInk ? "#000000" : accent};
      font-size: 8.5pt;
      font-weight: 700;
      letter-spacing: 0;
      text-transform: uppercase;
    }
    footer p {
      margin: 0 0 3pt;
    }
  `;
}
