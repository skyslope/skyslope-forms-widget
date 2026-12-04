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

  it('clears all existing ripples before adding a new one', async () => {
    const page = await newSpecPage({
      components: [SsIconButton],
      html: '<ss-icon-button></ss-icon-button>',
    });
    const button = page.root.shadowRoot.querySelector('button');

    button.click();
    const firstRipple = button.querySelector('.ripple');
    const extraRipple = page.doc.createElement('span');
    extraRipple.classList.add('ripple');
    button.appendChild(extraRipple);

    button.click();

    expect(button.querySelectorAll('.ripple')).toHaveLength(1);
    expect(firstRipple.parentNode).toBeNull();
    expect(extraRipple.parentNode).toBeNull();
  });

  it('centers a descendant click relative to the button in a scrolled viewport', async () => {
    const page = await newSpecPage({
      components: [SsIconButton],
      html: '<ss-icon-button></ss-icon-button>',
    });
    const button = page.root.shadowRoot.querySelector('button');
    Object.defineProperties(button, {
      clientWidth: { value: 32 },
      clientHeight: { value: 24 },
    });
    jest.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      x: 120, y: -12, left: 120, top: -12, right: 152, bottom: 12,
      width: 32, height: 24, toJSON: () => ({}),
    });
    const icon = page.doc.createElement('span');
    button.appendChild(icon);

    icon.dispatchEvent(Object.assign(
      new MouseEvent('click', { bubbles: true, detail: 1, clientX: 142, clientY: 5 }),
      { offsetX: 2, offsetY: 3, pageY: 245 },
    ));

    const ripple = button.querySelector<HTMLElement>('.ripple');
    expect(ripple.style.left).toBe('6px');
    expect(ripple.style.top).toBe('1px');
  });

  it('centers the ripple for a keyboard click with no pointer position', async () => {
    const page = await newSpecPage({
      components: [SsIconButton],
      html: '<ss-icon-button></ss-icon-button>',
    });
    const button = page.root.shadowRoot.querySelector('button');
    Object.defineProperties(button, {
      clientWidth: { value: 32 },
      clientHeight: { value: 24 },
    });
    jest.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      x: 120, y: -12, left: 120, top: -12, right: 152, bottom: 12,
      width: 32, height: 24, toJSON: () => ({}),
    });

    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0, clientX: 0, clientY: 0 }));

    const ripple = button.querySelector<HTMLElement>('.ripple');
    expect(ripple.style.left).toBe('0px');
    expect(ripple.style.top).toBe('-4px');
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
