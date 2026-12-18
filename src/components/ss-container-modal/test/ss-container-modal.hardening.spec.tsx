import { newSpecPage } from '@stencil/core/testing';
import { SsContainerModal } from '../ss-container-modal';

describe('ss-container-modal style overrides', () => {
  it.each([null, undefined])('keeps rendering when styleOverrides is set to %s', async overrides => {
    const page = await newSpecPage({
      components: [SsContainerModal],
      html: '<ss-container-modal></ss-container-modal>',
    });
    const modal = page.root as HTMLSsContainerModalElement;
    const shadow = modal.shadowRoot;

    modal.styleOverrides = { modalContent: { color: 'red' } };
    await page.waitForChanges();
    expect(shadow.querySelector<HTMLElement>('.modal-content').style.color).toBe('red');

    modal.styleOverrides = overrides;
    await page.waitForChanges();

    expect(modal.styleOverrides).toBe(overrides);
    expect(shadow.querySelector('.modal-overlay')).not.toBeNull();
    expect(shadow.querySelector('.modal-wrapper .max-width-container .modal-header')).not.toBeNull();
    expect(shadow.querySelector<HTMLElement>('.modal-content').style.color).toBe('');
  });

  it('keeps the nullish fallback empty when overrides come back', async () => {
    const page = await newSpecPage({
      components: [SsContainerModal],
      html: '<ss-container-modal></ss-container-modal>',
    });
    const modal = page.root as HTMLSsContainerModalElement;
    const content = () => modal.shadowRoot.querySelector<HTMLElement>('.modal-content');

    modal.styleOverrides = null;
    await page.waitForChanges();
    modal.styleOverrides = { modalContent: { color: 'blue' } };
    await page.waitForChanges();
    expect(content().style.color).toBe('blue');

    modal.styleOverrides = undefined;
    await page.waitForChanges();
    expect(content().style.color).toBe('');
    expect(modal.shadowRoot.querySelector('.modal-header')).not.toBeNull();
  });
});
