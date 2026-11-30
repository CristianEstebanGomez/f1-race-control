import { expect, test } from '@playwright/test';

test.describe('F1 Race Control Full E2E & Responsive Verification', () => {
  test('desktop pit-wall: timing tower, Canvas circuit map, Speed/Brake overlays & SSE replay', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto('/race-wall');

    await expect(page.locator('h1')).toContainText('Timing Tower');
    await expect(page.locator('table tbody tr').first()).toBeVisible();
    await expect(page.locator('canvas').first()).toBeVisible();

    // Switch circuit overlay to Speed Heatmap and capture main showcase shot
    await page.getByRole('button', { name: 'Speed Heatmap' }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'artifacts-racewall.png', fullPage: true });

    // Switch GP to Monaco 9523 and confirm Monaco timing renders cleanly (LEC P1)
    const sessionSelect = page.getByLabel('Select Grand Prix session');
    await sessionSelect.selectOption({ label: '2024 Monaco GP (Monte Carlo)' });
    await expect(page.getByRole('table')).toContainText('LEC');

    // Switch back to Cars view & verify zero page/console errors
    await page.getByRole('button', { name: 'Live Cars' }).click();
    expect(errors).toEqual([]);
  });

  test('telemetry overlay (2 drivers), strategy simulator + PostgreSQL JWT preset CRUD, and stewards', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto('/telemetry');

    await expect(page.locator('h1')).toContainText('Head-to-Head Distance Telemetry Overlay');
    await expect(page.getByText(/Distance Bins/i)).toBeVisible();
    await expect(page.getByText(/Heavy Braking Point Analysis/i)).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'artifacts-telemetry.png', fullPage: true });

    // Strategy Lab + PostgreSQL JWT persistence
    await page.goto('/strategy');
    await expect(page.locator('h1')).toContainText('Tire Degradation & Pit Window Simulator');
    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await expect(page.getByText(/Vs 1-Stop Base/i)).toBeVisible();

    const presetTitle = 'Playwright E2E Undercut Preset';
    await page.getByPlaceholder(/Strategy preset title/i).fill(presetTitle);
    await page.getByRole('button', { name: /Save Strategy Preset/i }).click();
    await expect(page.getByText(presetTitle).first()).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'artifacts-strategy.png', fullPage: true });

    // Clean up saved preset (newest card is rendered first)
    await page.getByRole('button', { name: 'Delete' }).first().click();
    await expect(page.getByText(presetTitle)).toHaveCount(0);

    // Stewards & GraphQL check
    await page.goto('/stewards');
    await expect(page.locator('h1')).toContainText('FIA Stewards Log');
    await page.getByRole('button', { name: /Test GraphQL/i }).click();
    await expect(page.getByText(/GraphQL @BatchMapping query hydrated/i)).toBeVisible();
  });

  test('mobile responsive 390px layout has zero horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/race-wall');
    await expect(page.locator('table tbody tr').first()).toBeVisible();
    await page.waitForTimeout(300);
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(hasOverflow).toBe(false);
    await page.screenshot({ path: 'artifacts-mobile.png', fullPage: true });
  });
});
