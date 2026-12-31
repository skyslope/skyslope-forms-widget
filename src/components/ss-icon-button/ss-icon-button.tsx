import { Component, Host, h } from '@stencil/core';

// Longer than the 600ms ripple animation; removes the ripple if animationend never fires.
const RIPPLE_FALLBACK_MS = 1000;

// Cleanup for each live ripple, so replacing one also clears its pending fallback timer.
const rippleCleanups = new WeakMap<Element, () => void>();

const createRipple = (event: MouseEvent) => {
  const button = event.currentTarget as HTMLButtonElement;
  button.querySelectorAll('.ripple').forEach((ripple) => (rippleCleanups.get(ripple) ?? (() => ripple.remove()))());

  const circle = button.ownerDocument.createElement('span');
  // The ripple is sized and placed in the button's own CSS pixels (its padding box), while
  // getBoundingClientRect and clientX/Y are viewport pixels. Divide by the rendered scale so a
  // host's positive, axis-aligned transform: scale() doesn't shift the ripple, and subtract the border.
  // CSS zoom and mirrored or rotated hosts aren't handled.
  const rect = button.getBoundingClientRect();
  const scaleX = button.offsetWidth > 0 && rect.width > 0 ? rect.width / button.offsetWidth : 1;
  const scaleY = button.offsetHeight > 0 && rect.height > 0 ? rect.height / button.offsetHeight : 1;
  const diameter = Math.max(button.clientWidth, button.clientHeight);
  const radius = diameter / 2;

  circle.style.width = circle.style.height = `${diameter}px`;
  // Keyboard and programmatic clicks have no pointer position (detail is 0), so center the ripple.
  const fromPointer = event.detail > 0;
  const x = fromPointer ? (event.clientX - rect.left) / scaleX - (button.clientLeft || 0) : button.clientWidth / 2;
  const y = fromPointer ? (event.clientY - rect.top) / scaleY - (button.clientTop || 0) : button.clientHeight / 2;
  circle.style.left = `${x - radius}px`;
  circle.style.top = `${y - radius}px`;
  circle.classList.add('ripple');

  // Schedule in the button's own window so the timer belongs to the same realm as the ripple, and
  // clear it once the ripple is gone so rapid clicks don't pile up pending timers.
  const view = button.ownerDocument.defaultView ?? window;
  let fallback: number | undefined;
  const remove = () => {
    if (fallback !== undefined) {
      view.clearTimeout(fallback);
      fallback = undefined;
    }
    rippleCleanups.delete(circle);
    circle.remove();
  };
  rippleCleanups.set(circle, remove);
  circle.addEventListener('animationend', remove, { once: true });
  circle.addEventListener('animationcancel', remove, { once: true });
  fallback = view.setTimeout(remove, RIPPLE_FALLBACK_MS);

  button.appendChild(circle);
};

@Component({
  tag: 'ss-icon-button',
  styleUrl: 'ss-icon-button.css',
  shadow: true,
})
export class SsIconButton {
  private onClickHandler(e: MouseEvent) {
    createRipple(e);
  }

  render() {
    return (
      <Host>
        <button class='icon-button' onClick={this.onClickHandler}>
          <slot></slot>
        </button>
      </Host>
    );
  }
}
