import { boot, expect, test } from './harness';

async function reloadCalls(stub: Awaited<ReturnType<typeof boot>>) {
  return (await stub.commands()).filter((entry) => entry.cmd === 'reload_webview');
}

test.describe('interface reload actions', () => {
  test('reloads the current window from the View menu', async ({ page }) => {
    const stub = await boot(page, { windows: true });
    await page.getByTestId('menu-file-trigger').click();
    await page.getByTestId('menu-file-view').click();
    await page.getByTestId('menu-file-reload-interface').click();
    await expect
      .poll(() => reloadCalls(stub))
      .toEqual([{ cmd: 'reload_webview', args: { resetCache: false, allWindows: false } }]);
  });

  test('resets the cache and reloads all windows from Help', async ({ page }) => {
    const stub = await boot(page, { windows: true });
    await page.getByTestId('menu-file-trigger').click();
    await page.getByTestId('menu-file-help').click();
    await page.getByTestId('menu-file-reset-ui-cache').click();
    await expect
      .poll(() => reloadCalls(stub))
      .toEqual([{ cmd: 'reload_webview', args: { resetCache: true, allWindows: true } }]);
  });

  test('offers both actions in the command palette', async ({ page }) => {
    const stub = await boot(page, { windows: true });
    await page.keyboard.press('Control+p');
    const input = page.getByTestId('palette-input');
    await input.fill('reset interface cache');
    await page
      .getByTestId('palette-item')
      .filter({ hasText: 'Reset Interface Cache & Reload' })
      .click();
    await expect
      .poll(() => reloadCalls(stub))
      .toEqual([{ cmd: 'reload_webview', args: { resetCache: true, allWindows: true } }]);
  });

  test('reloads the current window from its default shortcut', async ({ page }) => {
    const stub = await boot(page, { windows: true });
    await page.keyboard.press('Control+r');
    await expect
      .poll(() => reloadCalls(stub))
      .toEqual([{ cmd: 'reload_webview', args: { resetCache: false, allWindows: false } }]);
  });
});
