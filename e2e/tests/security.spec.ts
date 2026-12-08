import { expect, test } from '@playwright/test';
import { API_URL } from '../env';

test('document : CSP du build, Referer coupé, fsq_token retiré, API joignable', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy|Refused to/i.test(message.text())) violations.push(message.text());
  });

  const response = await page.goto('/?fsq_token=a.b.c');
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain(`connect-src 'self' ${new URL(API_URL).origin}`);
  await expect(page).not.toHaveURL(/fsq_token/);

  // Un fetch de la page passe par sa CSP : l'API configurée au build doit rester joignable.
  await expect(page.getByLabel('Email')).toBeVisible();
  const status = await page.evaluate((api) => fetch(`${api}/themes`).then((res) => res.status), API_URL);
  expect(status).toBe(200);
  expect(violations).toEqual([]);
});
