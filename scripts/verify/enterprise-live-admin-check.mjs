#!/usr/bin/env node

import { createRequire } from "node:module";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const projectRoot = process.cwd();
const url =
  process.env.ADMIN_CENTER_URL ??
  "http://127.0.0.1:8082/admin-center?qa=renewal-readiness-live";
const screenshotDir = path.resolve(projectRoot, process.env.ADMIN_CENTER_SCREENSHOT_DIR ?? "work");
const screenshotStabilizerCss = `
  * {
    -ms-overflow-style: none !important;
    scrollbar-width: none !important;
  }

  *::-webkit-scrollbar {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }

  *::-webkit-scrollbar-thumb {
    background: transparent !important;
  }
`;

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    return require(path.join(projectRoot, "work/pw-runner/node_modules/playwright"));
  }
}

function countMobileBottomLeftDarkPixels(screenshotPath) {
  const { PNG } = require("pngjs");
  const png = PNG.sync.read(readFileSync(screenshotPath));
  let darkPixels = 0;

  for (let y = 790; y < Math.min(836, png.height); y += 1) {
    for (let x = 8; x < Math.min(52, png.width); x += 1) {
      const index = (png.width * y + x) << 2;
      const red = png.data[index];
      const green = png.data[index + 1];
      const blue = png.data[index + 2];
      const alpha = png.data[index + 3];

      if (alpha > 200 && red < 45 && green < 45 && blue < 45) {
        darkPixels += 1;
      }
    }
  }

  return darkPixels;
}

async function captureStableAdminScreenshot(page, item, screenshotPath) {
  let bottomLeftOverlayPixels = 0;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.mouse.move(item.viewport.width - 2, Math.floor(item.viewport.height / 2));
    await page.waitForTimeout(attempt === 0 ? 250 : 750);
    await page.screenshot({ fullPage: true, path: screenshotPath });
    bottomLeftOverlayPixels =
      item.name === "mobile" ? countMobileBottomLeftDarkPixels(screenshotPath) : 0;

    if (bottomLeftOverlayPixels < 500) {
      break;
    }
  }

  return bottomLeftOverlayPixels;
}

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: true });
  const cases = [
    {
      name: "mobile",
      viewport: { width: 390, height: 844 }
    },
    {
      name: "desktop",
      viewport: { width: 1440, height: 1100 }
    }
  ];
  const results = [];

  mkdirSync(screenshotDir, { recursive: true });

  for (const item of cases) {
    const page = await browser.newPage({ viewport: item.viewport });
    const responses = [];
    const consoleMessages = [];
    const screenshotPath = path.join(screenshotDir, `admin-renewal-live-${item.name}.png`);

    page.on("response", (response) => {
      const responseUrl = response.url();

      if (responseUrl.includes("/api/enterprise")) {
        responses.push({
          status: response.status(),
          url: responseUrl
        });
      }
    });
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type())) {
        consoleMessages.push(`${message.type()}: ${message.text()}`);
      }
    });

    await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
    await page.addStyleTag({ content: screenshotStabilizerCss });
    const text = await page.locator("body").innerText({ timeout: 10000 });
    const bottomLeftOverlayPixels = await captureStableAdminScreenshot(page, item, screenshotPath);
    await page.close();

    results.push({
      ok:
        !text.includes("Enterprise Sync Issue") &&
        text.includes("Procurement Readiness Packet") &&
        text.includes("Enterprise Trust Evidence") &&
        text.includes("Renewal readiness") &&
        responses.every((response) => response.status < 400) &&
        consoleMessages.length === 0 &&
        statSync(screenshotPath).size > 5000 &&
        bottomLeftOverlayPixels < 500,
      name: item.name,
      viewport: item.viewport,
      screenshotPath,
      screenshotBytes: statSync(screenshotPath).size,
      bottomLeftOverlayPixels,
      hasSyncIssue: text.includes("Enterprise Sync Issue"),
      hasProcurementReadiness: text.includes("Procurement Readiness Packet"),
      hasEnterpriseTrustEvidence: text.includes("Enterprise Trust Evidence"),
      hasRenewalReadiness: text.includes("Renewal readiness"),
      responseIssues: responses.filter((response) => response.status >= 400),
      consoleMessages
    });
  }

  await browser.close();

  const result = {
    ok: results.every((item) => item.ok),
    url,
    results
  };

  console.log(JSON.stringify(result, null, 2));

  if (!result.ok) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
