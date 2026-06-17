import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import {
  EnterprisePdfTheme,
  SchoolBranding,
  TenantExportPolicy
} from "@/features/enterprise/types";
import { GeneratedResource } from "@/features/resource-generation/types";
import { cleanTemplate } from "./templates/cleanTemplate";
import { kidFriendlyTemplate } from "./templates/kidFriendlyTemplate";
import { lowInkTemplate } from "./templates/lowInkTemplate";
import { PaperSize } from "./templates/templateUtils";

export interface ExportPdfOptions {
  paperSize?: PaperSize;
  branding?: SchoolBranding;
  exportPolicy?: TenantExportPolicy;
}

function teacherSelectedTheme(resource: GeneratedResource): EnterprisePdfTheme {
  if (resource.input.visualStyle === "kid_friendly") {
    return "kid_friendly";
  }

  if (resource.input.visualStyle === "low_ink" || resource.input.colorMode === "low_ink") {
    return "low_ink";
  }

  return "clean";
}

function resolvePdfTheme(
  resource: GeneratedResource,
  options: ExportPdfOptions
): EnterprisePdfTheme {
  const teacherTheme = teacherSelectedTheme(resource);

  if (options.exportPolicy && !options.exportPolicy.allowTeacherPdfThemeOverride) {
    return options.exportPolicy.defaultPdfTheme;
  }

  if (teacherTheme !== "clean") {
    return teacherTheme;
  }

  return options.exportPolicy?.defaultPdfTheme ?? "clean";
}

export async function exportResourcePdf(
  resource: GeneratedResource,
  options: ExportPdfOptions = {}
): Promise<string> {
  const paperSize = options.paperSize ?? options.exportPolicy?.defaultPaperSize ?? "letter";
  const theme = resolvePdfTheme(resource, options);
  const template =
    theme === "kid_friendly"
      ? kidFriendlyTemplate
      : theme === "low_ink"
        ? lowInkTemplate
        : cleanTemplate;

  const html = template(resource, {
    paperSize,
    branding: options.branding,
    exportPolicy: options.exportPolicy
  });
  const file = await Print.printToFileAsync({
    html,
    base64: false
  });

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      UTI: "com.adobe.pdf",
      mimeType: "application/pdf",
      dialogTitle: `${resource.title}.pdf`
    });
  }

  return file.uri;
}
