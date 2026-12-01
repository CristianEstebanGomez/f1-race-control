import { expect, Page, test } from '@playwright/test';

function attachErrorCollectors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      errors.push(`HTTP ${res.status()} ${res.request().method()} ${res.url()}`);
    }
  });
  return errors;
}

test.describe('F1 Race Control — Intense End-to-End & AI Verification', () => {
  test('1. Race Wall timing tower, circuit tracker & 8x SSE replay', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    await expect(page.locator('tbody').getByText('VER', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('columnheader', { name: 'Gap / Int' })).toBeVisible();

    const replayBtn = page.getByRole('button', { name: /Replay/i });
    await replayBtn.click();
    await page.waitForTimeout(1_500);
    await replayBtn.click();

    await page.getByLabel('Select Grand Prix session').selectOption({ index: 1 });
    await page.waitForTimeout(600);
    await page.getByLabel('Select Grand Prix session').selectOption({ index: 0 });
    await expect(page.locator('tbody').getByText('VER', { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.screenshot({ path: test.info().outputPath('racewall.png'), fullPage: false });
    expect(errors).toEqual([]);
  });

  test('2. Telemetry Overlay & AI Race Engineer radio console + BYOK + clipboard', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/telemetry');

    await expect(page.getByText('Head-to-Head Distance Telemetry Overlay')).toBeVisible();
    await expect(page.getByText('Zone 1')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Box, Box! AI Race Engineer')).toBeVisible();
    await expect(page.getByText('RADIO', { exact: true })).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: /OpenRouter :free \/ BYOK/i }).click();
    await expect(page.getByLabel('OpenRouter Model')).toBeVisible();
    await page.getByRole('button', { name: /Hide OpenRouter BYOK/i }).click();

    const question = '¿Cómo va Alonso en esta vuelta?';
    await page.getByLabel('Race Engineer question').fill(question);
    const [answer] = await Promise.all([
      page.waitForResponse((response) =>
        response.url().endsWith('/api/v1/ai/race-engineer') &&
        response.request().postDataJSON().question === question,
      ),
      page.getByRole('button', { name: 'Ask Race Engineer' }).click(),
    ]);
    expect(await answer.json()).toMatchObject({
      source: 'deterministic_telemetry_engineer',
      fallback_reason: 'key_missing',
    });
    await expect(page.getByText('No model key is configured.', { exact: false })).toBeVisible();
    await expect(page.getByText(/Cue:/)).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Copy Call' }).click();
    await expect(page.getByRole('button', { name: 'Copied Call' })).toBeVisible();

    await page.screenshot({ path: test.info().outputPath('telemetry.png'), fullPage: false });
    expect(errors).toEqual([]);
  });

  test('3. Strategy Simulator, AI Strategist & PostgreSQL persistence', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/strategy');

    await expect(page.getByText('Tire Degradation & Pit Window Simulator')).toBeVisible();
    await expect(page.getByText(/Official OpenF1 Tyre Stint Allocation Matrix/)).toBeVisible({ timeout: 15_000 });

    await page.getByRole('button', { name: 'Run Simulation' }).click();
    await page.getByRole('button', { name: 'Evaluate undercut window vs 1-stop' }).click();
    await expect(page.getByText(/Cue:/)).toBeVisible({ timeout: 10_000 });

    const presetName = `E2E Two-Stop ${Date.now().toString().slice(-4)}`;
    await page.getByPlaceholder(/Strategy preset title/i).fill(presetName);
    await page.getByRole('button', { name: /Save Strategy Preset/i }).click();
    await expect(page.getByText(presetName)).toBeVisible({ timeout: 10_000 });

    await page.screenshot({ path: test.info().outputPath('strategy.png'), fullPage: false });
    expect(errors).toEqual([]);
  });

  test('4. Stewards AI FIA Narrator, GraphQL @BatchMapping & mobile 390px overflow check', async ({ page }) => {
    const errors = attachErrorCollectors(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/stewards');

    await expect(page.getByText('FIA Stewards Log, Weather & OpenF1 Sync')).toBeVisible();
    await expect(page.getByText('Box, Box! AI Race Engineer')).toBeVisible();
    await page.getByRole('button', { name: 'Summarize FIA hazards & yellow risk' }).click();
    await expect(page.getByText(/Cue:/)).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: /Test GraphQL/i }).click();
    await expect(page.getByText(/GraphQL @BatchMapping query hydrated/)).toBeVisible({ timeout: 10_000 });

    await page.screenshot({ path: test.info().outputPath('stewards.png'), fullPage: false });

    // Mobile 390px check across all 4 routes
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ['/', '/telemetry', '/strategy', '/stewards']) {
      await page.goto(route);
      await page.waitForTimeout(450);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow on ${route} at 390px`).toBeLessThanOrEqual(2);
    }

    expect(errors).toEqual([]);
  });
});
