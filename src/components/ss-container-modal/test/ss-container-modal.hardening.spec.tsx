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

  it('shares the same frozen fallback across nullish renders', async () => {
    const page = await newSpecPage({
      components: [SsContainerModal],
      html: '<ss-container-modal></ss-container-modal>',
    });
    const modal = page.root as HTMLSsContainerModalElement;
    const instance: SsContainerModal = page.rootInstance;

    modal.styleOverrides = null;
    await page.waitForChanges();
    const fallback = instance['resolvedStyleOverrides'];

    modal.styleOverrides = undefined;
    await page.waitForChanges();

    expect(instance['resolvedStyleOverrides']).toBe(fallback);
    expect(Object.isFrozen(fallback)).toBe(true);
  });
});
