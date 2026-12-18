import { E2EPage, newE2EPage } from '@stencil/core/testing';

// E2EPage hides puppeteer's screenshot() in its types, but the method is there at runtime.
const screenshot = (page: unknown, path?: string): Promise<Buffer> =>
  (page as { screenshot(options: { path?: string }): Promise<Buffer> }).screenshot({ path });

// Set WIDGET_E2E_SHOT_DIR to keep the screenshots as review evidence.
const shotPath = (name: string): string | undefined => {
  const dir = process.env.WIDGET_E2E_SHOT_DIR;
  return dir === undefined || dir === '' ? undefined : `${dir}/${name}`;
};

type Overrides = HTMLSsContainerModalElement['styleOverrides'] | null;


// Sets the overrides together with a roundedEdges flip, then checks the flip reached the DOM.
// A render that throws leaves the previous DOM in place, so this proves the new render completed.
const setOverrides = async (page: E2EPage, overrides: Overrides, selector = 'ss-container-modal') => {
  await page.$eval(selector, (el: HTMLSsContainerModalElement) => {
    (el as { roundedEdges: boolean }).roundedEdges = false;
  });
  await page.waitForChanges();
  const roundedBefore = await page.$eval(selector, (el: HTMLElement) =>
    el.shadowRoot.querySelector('.modal-content').classList.contains('rounded-edges'));
  expect(roundedBefore).toBe(false);
  await page.$eval(selector, (el: HTMLSsContainerModalElement, value: Overrides) => {
    el.styleOverrides = value;
    (el as { roundedEdges: boolean }).roundedEdges = true;
  }, overrides);
  await page.waitForChanges();
  const rendered = await page.$eval(selector, (el: HTMLElement) =>
    el.shadowRoot.querySelector('.modal-content').classList.contains('rounded-edges'));
  expect(rendered).toBe(true);
};

const modalStyles = (page: E2EPage) => page.$eval('ss-container-modal', (el: HTMLElement) => {
  const pick = (selector: string) => {
    const node = el.shadowRoot.querySelector(selector);
    if (node == null) return null;
    const style = getComputedStyle(node);
    return { color: style.color, background: style.backgroundColor, inline: node.getAttribute('style') || null };  // an emptied style attribute is the same as none
  };
  return {
    overlay: pick('.modal-overlay'),
    wrapper: pick('.modal-wrapper'),
    maxWidth: pick('.max-width-container'),
    header: pick('.modal-header'),
    content: pick('.modal-content'),
  };
});

// Stencil catches render exceptions and reports them with console.error, so collect those too.
const trackErrors = (page: E2EPage) => {
  const errors: string[] = [];
  const pending: Promise<void>[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const [first] = message.args();
    const text = first === undefined ? Promise.resolve(message.text())
      : first.evaluate(value => (value instanceof Error ? value.message : String(value))).catch(() => message.text());
    pending.push(text.then(value => { errors.push(value); }));
  });
  // Resolves once every console message so far has been read back from the page.
  return async () => {
    await Promise.all(pending);
    return errors;
  };
};

describe('ss-container-modal nullish style overrides (browser)', () => {
  it('renders exactly like the defaults when overrides are null or undefined', async () => {
    const page = await newE2EPage();
    const readErrors = trackErrors(page);
    await page.setViewport({ width: 480, height: 320 });
    await page.setContent('<ss-container-modal></ss-container-modal>');

    const defaults = await modalStyles(page);
    const defaultShot = await screenshot(page, shotPath(`modal-default.png`));

    for (const value of [null, undefined] as Overrides[]) {
      await setOverrides(page, value);
      expect(await modalStyles(page)).toEqual(defaults);
      const shot = await screenshot(page, shotPath(`modal-${String(value)}.png`));
      expect(Buffer.compare(Buffer.from(shot), Buffer.from(defaultShot))).toBe(0);
    }

    expect(await readErrors()).toEqual([]);
  });

  it('applies object overrides after a nullish render and drops them again', async () => {
    const page = await newE2EPage();
    const readErrors = trackErrors(page);
    await page.setViewport({ width: 480, height: 320 });
    await page.setContent('<ss-container-modal></ss-container-modal>');
    const defaults = await modalStyles(page);

    await setOverrides(page, null);
    await setOverrides(page, {
      modalContent: { backgroundColor: 'rgb(255, 0, 0)', outline: '4px solid rgb(255, 0, 0)' },
      modalHeader: { backgroundColor: 'rgb(0, 0, 255)' },
    });
    const overridden = await modalStyles(page);
    await screenshot(page, shotPath(`modal-object.png`));
    expect(overridden.content.background).toBe('rgb(255, 0, 0)');
    expect(overridden.header.background).toBe('rgb(0, 0, 255)');

    await setOverrides(page, undefined);
    expect(await modalStyles(page)).toEqual(defaults);
    expect(await readErrors()).toEqual([]);
  });

  it('keeps two modal instances independent when only one gets nullish overrides', async () => {
    const page = await newE2EPage();
    const readErrors = trackErrors(page);
    await page.setContent(`
      <ss-container-modal id="one" show-overlay="false"></ss-container-modal>
      <ss-container-modal id="two" show-overlay="false"></ss-container-modal>
    `);

    await setOverrides(page, { modalContent: { backgroundColor: 'rgb(0, 128, 0)' } }, '#two');
    await setOverrides(page, null, '#one');

    const backgrounds = await page.evaluate(() => ['#one', '#two'].map(id =>
      getComputedStyle(document.querySelector(id).shadowRoot.querySelector('.modal-content')).backgroundColor));
    expect(backgrounds[1]).toBe('rgb(0, 128, 0)');
    expect(backgrounds[0]).not.toBe('rgb(0, 128, 0)');
    // A second inline container always logs this existing warning; anything else is a failure.
    const unexpected = (await readErrors()).filter(text => !text.startsWith('Reload Callback is already defined'));
    expect(unexpected).toEqual([]);
  });
});
