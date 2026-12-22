// Run against `npm run dev`: MERGE_TEST_BASE_URL=http://localhost:3000 node scripts/test-merged-routing.cjs
// Requires a Playwright Firefox browser. No real accounts or writes to the backend.
const { firefox } = require('playwright');
const assert = require('node:assert/strict');
const base = process.env.MERGE_TEST_BASE_URL || 'http://localhost:3000';

async function main() {
  for (const [path, status, target] of [
    ['/students/info', 200], ['/puppylove-tnc', 200],
    ['/students', 307, '/login'], ['/students/stats', 307, '/login'],
    ['/stats', 307, '/students/stats'], ['/info', 307, '/students/info'],
    ['/profile', 307, '/'], ['/students/puppylove-tnc', 307, '/puppylove-tnc'],
    ['/students-static/GenericMale.png', 200],
  ]) {
    const response = await fetch(base + path, { redirect: 'manual' });
    assert.equal(response.status, status, path);
    if (target) assert.equal(new URL(response.headers.get('location'), base).pathname, target);
    console.log('PASS', path);
  }
  const browser = await firefox.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_FIREFOX_EXECUTABLE || undefined });
  try {
    for (const visible of [false, true]) {
      const context = await browser.newContext();
      await context.addCookies([{ name: 'auth_token', value: 'mock-session', url: base }]);
      let authCalls = 0;
      let statsCalls = 0;
      await context.route('**/api/auth/me', route => {
        authCalls++;
        return route.fulfill({ status: visible ? 200 : 203, json: { success: true, role: 0, status: visible ? 'visible' : 'hidden' } });
      });
      await context.route('**/api/search/**', route => route.fulfill({ json: { profiles: [], requestTime: Date.now(), changes: [] } }));
      await context.route('**/api/puppylove/stats', route => {
        statsCalls++;
        return route.fulfill({ status: 403, json: { error: 'Not published' } });
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(() => localStorage.setItem('merge-test-preference', 'keep'));
      await page.goto(base + '/students');
      if (visible) {
        await page.getByText('Showing', { exact: false }).first().waitFor({ timeout: 30000 });
        await page.locator('button').filter({ has: page.locator('svg.lucide-info') }).click();
        await page.waitForURL(base + '/students/info');
        assert.equal(authCalls, 1, 'client navigation must reuse the shared session');
      } else {
        await page.getByText('Please make your profile visible', { exact: false }).waitFor();
        assert.equal(new URL(page.url()).pathname, '/students', 'hidden profile remains authenticated');
      }
      assert.equal(await page.evaluate(() => localStorage.getItem('merge-test-preference')), 'keep');
      for (const path of ['/students/stats', '/students/info', '/puppylove-tnc']) {
        await page.goto(base + path);
        await page.waitForLoadState('networkidle');
      }
      assert.deepEqual(errors, [], 'no client runtime errors');
      assert.equal(statsCalls, 0, 'inactive PuppyLove must not call its disabled backend');
      await context.close();
      console.log('PASS browser:', visible ? 'visible profile, worker, shared navigation' : 'hidden profile');
    }
    const expired = await browser.newContext();
    await expired.addCookies([{ name: 'auth_token', value: 'expired-mock-session', url: base }]);
    await expired.route('**/api/auth/me', route => route.fulfill({ status: 401, json: { error: 'Expired' } }));
    const page = await expired.newPage();
    await page.goto(base + '/students');
    await page.waitForURL(url => url.pathname === '/login');
    assert.equal(new URL(page.url()).searchParams.get('callbackUrl'), '/students');
    await expired.close();
    console.log('PASS expired session returns to Search after login');
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
