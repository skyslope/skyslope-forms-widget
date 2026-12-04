import { Component, Host, h } from '@stencil/core';

const createRipple = (event: MouseEvent) => {
  const button = event.currentTarget as HTMLButtonElement;
  button.querySelectorAll('.ripple').forEach((ripple) => ripple.remove());

  const circle = button.ownerDocument.createElement('span');
  const rect = button.getBoundingClientRect();
  const diameter = Math.max(button.clientWidth, button.clientHeight);
  const radius = diameter / 2;

  circle.style.width = circle.style.height = `${diameter}px`;
  // Keyboard and programmatic clicks have no pointer position (detail is 0), so center the ripple.
  const fromPointer = event.detail > 0;
  const x = fromPointer ? event.clientX - rect.left : rect.width / 2;
  const y = fromPointer ? event.clientY - rect.top : rect.height / 2;
  circle.style.left = `${x - radius}px`;
  circle.style.top = `${y - radius}px`;
  circle.classList.add('ripple');
  circle.addEventListener('animationend', () => circle.remove(), { once: true });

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
