import { newE2EPage } from '@stencil/core/testing';

// E2EPage hides puppeteer's screenshot() in its types, but the method is there at runtime.
const screenshot = (page: unknown, path?: string): Promise<Buffer> =>
  (page as { screenshot(options: { path?: string }): Promise<Buffer> }).screenshot({ path });

// Set WIDGET_E2E_SHOT_DIR to keep the screenshots as review evidence.
const shotPath = (name: string): string | undefined => {
  const dir = process.env.WIDGET_E2E_SHOT_DIR;
  return dir === undefined || dir === '' ? undefined : `${dir}/${name}`;
};

// Counts ripples in each widget's shadow root and in the host page's light DOM.
const countRipples = () => {
  const inShadow = (selector: string) => document.querySelector(selector).shadowRoot.querySelectorAll('.ripple').length;
  return {
    a: inShadow('#a'),
    b: inShadow('#b'),
    host: document.querySelectorAll('.ripple').length,
  };
};

describe('ss-icon-button ripple isolation (browser)', () => {
  it('keeps each ripple inside the clicked widget instance', async () => {
    const page = await newE2EPage();
    await page.setContent(`
      <span class="ripple" id="host-ripple"></span>
      <ss-icon-button id="a">A</ss-icon-button>
      <ss-icon-button id="b">B</ss-icon-button>
    `);

    // Synthetic pointer clicks in one task, so the 600ms animation can't end between them.
    const counts = await page.evaluate(() => {
      const button = (id: string) => document.querySelector(id).shadowRoot.querySelector('button');
      const click = (id: string) => button(id).dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, detail: 1, clientX: 5, clientY: 5 }));
      const count = (id: string) => document.querySelector(id).shadowRoot.querySelectorAll('.ripple').length;
      const afterA = { a: count('#a'), b: count('#b') };
      click('#a');
      const afterClickA = { a: count('#a'), b: count('#b') };
      const rippleA = document.querySelector('#a').shadowRoot.querySelector('.ripple');
      click('#b');
      const afterClickB = { a: count('#a'), b: count('#b'), aKept: rippleA.isConnected };
      click('#a');
      click('#a');
      const afterRepeatA = { a: count('#a'), b: count('#b') };
      return {
        afterA,
        afterClickA,
        afterClickB,
        afterRepeatA,
        hostRipple: document.getElementById('host-ripple')?.isConnected ?? false,
      };
    });

    expect(counts.afterA).toEqual({ a: 0, b: 0 });
    expect(counts.afterClickA).toEqual({ a: 1, b: 0 });
    expect(counts.afterClickB).toEqual({ a: 1, b: 1, aKept: true });
    expect(counts.afterRepeatA).toEqual({ a: 1, b: 1 });
    expect(counts.hostRipple).toBe(true);
  });

  it('removes a real mouse-click ripple after its animation and leaves the host page alone', async () => {
    const page = await newE2EPage();
    await page.setContent(`
      <span class="ripple" id="host-ripple"></span>
      <ss-icon-button id="a">A</ss-icon-button>
      <ss-icon-button id="b">B</ss-icon-button>
    `);

    const button = await page.find('#a >>> button');
    await button.click();
    expect(await page.evaluate(countRipples)).toEqual({ a: 1, b: 0, host: 1 });

    // The animation is 600ms and the fallback 1000ms; either way the ripple is gone after this.
    await page.waitForFunction(() => document.querySelector('#a').shadowRoot.querySelectorAll('.ripple').length === 0, { timeout: 2000 });
    expect(await page.evaluate(countRipples)).toEqual({ a: 0, b: 0, host: 1 });
  });

  it('renders the same before and after a ripple has come and gone', async () => {
    const page = await newE2EPage();
    await page.setViewport({ width: 200, height: 80 });
    await page.setContent(`
      <ss-icon-button id="a">A</ss-icon-button>
      <ss-icon-button id="b">B</ss-icon-button>
    `);

    const before = await screenshot(page, shotPath(`ripple-before.png`));
    const button = await page.find('#a >>> button');
    await button.click();
    await page.waitForTimeout(150);
    await screenshot(page, shotPath(`ripple-mid.png`));
    await page.waitForFunction(() => document.querySelector('#a').shadowRoot.querySelectorAll('.ripple').length === 0, { timeout: 2000 });
    // Let the hover/focus state settle the same way as before the click.
    await page.mouse.move(199, 79);
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await page.waitForTimeout(450);
    const after = await screenshot(page, shotPath(`ripple-after.png`));

    expect(Buffer.compare(Buffer.from(before), Buffer.from(after))).toBe(0);
  });
});
