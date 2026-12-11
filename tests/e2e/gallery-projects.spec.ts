import { expect, test } from "@playwright/test";

// E2E (Task_56): Galerie → „Dämmung vergleichen“ öffnet das Projekt mit drei Varianten; in der Vergleichsansicht
// „Alle rechnen“ (stationär, Lauf-Einstellungen aus der Datei), die Tabelle markiert 16 cm EPS als beste Variante
// beim Wärmestrom (★ bester, Form + Text) und zeigt Δ zu A. Screenshot mit HEAT2D_E2E_SHOTS=<Ordner>.

const SHOTS = process.env.HEAT2D_E2E_SHOTS;
test.use({ locale: "de-DE" });

test("Galerie: Projektbeispiel öffnen, alle rechnen, Vergleich zeigt die beste Variante", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("play")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("file-menu").click();
  await page.getByTestId("file-gallery").click();
  await expect(page.getByTestId("gallery-cases").first()).toHaveText("3 Varianten");
  if (SHOTS) await page.getByTestId("gallery").screenshot({ path: `${SHOTS}/galerie-varianten.png` });
  await page.getByTestId("gallery-open-daemmung-varianten").click();

  const tabs = page.getByTestId("case-tab");
  await expect(tabs).toHaveCount(3);
  await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
  await expect(tabs.nth(1)).toContainText("von ohne Dämmung");
  await expect(tabs.nth(2)).toContainText("von ohne Dämmung");

  await page.getByTestId("case-compare").click();
  await expect(page.getByTestId("compare-dialog")).toBeVisible();
  await expect(page.getByTestId("compare-kind-steady")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("compare-run-all").click();
  await expect(page.locator("[data-testid=case-result][data-status=current]")).toHaveCount(3, {
    timeout: 120_000,
  });
  await expect(page.getByTestId("compare-table")).toBeVisible();
  await expect(page.getByTestId("compare-col")).toHaveCount(3);

  const q = page.locator('tr[data-row="sensor.Q1"] [data-testid=compare-cell]');
  await expect(q).toHaveCount(3);
  await expect(q.nth(2)).toHaveClass(/is-best/);
  await expect(q.nth(2)).toContainText("★ bester");
  await expect(q.nth(0)).not.toHaveClass(/is-best/);
  await expect(q.nth(1).getByTestId("compare-delta")).toContainText("Δ");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/galerie-varianten-vergleich.png` });
});
