import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const EVIDENCE = join(process.cwd(), "..", "docs/audit/evidence/round2");

async function seriousViolations(page: Page, name: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  mkdirSync(EVIDENCE, { recursive: true });
  writeFileSync(join(EVIDENCE, name), JSON.stringify(results, null, 2));
  return results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
}

test("empty dashboard has no serious accessibility violations", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Surge AI" })).toBeVisible();
  expect(await seriousViolations(page, "axe-empty.json")).toEqual([]);
});

test("S2 flood detour works with the keyboard-only road picker", async ({ page }) => {
  const roadsLoaded = page.waitForResponse(
    (response) => response.url().includes("/map/roads") && response.ok(),
  );
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Start" })).toBeEnabled();
  await page.getByLabel("Mode").selectOption("offline_sim");
  await page.getByRole("button", { name: "Start" }).click();
  await roadsLoaded;

  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "20×" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();

  const road = page.getByRole("combobox", { name: "Road" });
  await expect(road).toBeEnabled();
  await road.click();
  await road.fill("306599570,3158827778,0");
  await road.press("Enter");

  const flood = page.getByRole("button", { name: "Flood this road" }).first();
  await expect(flood).toBeEnabled();
  await flood.click();

  await expect(page.getByText(/Accepted|Not accepted/).first()).toBeVisible();
  await expect(page.getByText("block_road").first()).toBeVisible();
  await expect(page.getByText("commit_detour").first()).toBeVisible();

  const map = page.getByRole("region", { name: /road map/i });
  await expect(map).toBeVisible();
  const pane = page.locator(".leaflet-map-pane");
  const before = await pane.getAttribute("style");
  await map.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => pane.getAttribute("style"))
    .not.toBe(before);

  expect(await seriousViolations(page, "axe-flood.json")).toEqual([]);
});
