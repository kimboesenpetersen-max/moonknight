import { test, expect } from '@playwright/test';

test('uden WebGL vises en forståelig besked i stedet for en sort skærm', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = function () { return null; } as typeof HTMLCanvasElement.prototype.getContext;
  });
  await page.goto('./');
  await expect(page.locator('#fatal')).toBeVisible();
  await expect(page.locator('#fatal')).toContainText('Grafikken kunne ikke starte');
  await expect(page.locator('#title')).toBeHidden();
});
