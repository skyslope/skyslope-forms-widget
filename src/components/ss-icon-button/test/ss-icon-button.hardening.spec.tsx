import { newSpecPage } from '@stencil/core/testing';
import { SsIconButton } from '../ss-icon-button';

describe('ss-icon-button ripple', () => {
  it('leaves a host-page ripple in place when the button is clicked', async () => {
    const page = await newSpecPage({
      components: [SsIconButton],
      html: '<div class="ripple"></div><ss-icon-button></ss-icon-button>',
    });
    const hostRipple = page.body.querySelector('.ripple');
    const button = page.root.shadowRoot.querySelector('button');

    button.click();

    expect(hostRipple.parentNode).toBe(page.body);
    expect(page.body.querySelector('.ripple')).toBe(hostRipple);
    expect(button.querySelectorAll('.ripple')).toHaveLength(1);
  });

  it('replaces the previous ripple during repeated clicks', async () => {
    const page = await newSpecPage({
      components: [SsIconButton],
      html: '<ss-icon-button></ss-icon-button>',
    });
    const button = page.root.shadowRoot.querySelector('button');

    button.click();
    const firstRipple = button.querySelector('.ripple');
    expect(firstRipple).not.toBeNull();

    for (let click = 0; click < 3; click++) {
      button.click();
      expect(button.querySelectorAll('.ripple')).toHaveLength(1);
    }
    expect(firstRipple.parentNode).toBeNull();
  });

  it('removes the ripple when its animation ends', async () => {
    const page = await newSpecPage({
      components: [SsIconButton],
      html: '<ss-icon-button></ss-icon-button>',
    });
    const button = page.root.shadowRoot.querySelector('button');

    button.click();
    const ripple = button.querySelector('.ripple');
    expect(ripple).not.toBeNull();
    ripple.dispatchEvent(new Event('animationend'));

    expect(button.querySelector('.ripple')).toBeNull();
  });
});
