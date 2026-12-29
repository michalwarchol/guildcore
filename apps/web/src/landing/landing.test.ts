import { fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import page from '../../index.html?raw';
import { addEmbers, setUpMenu } from './landing';

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector);
  if (!element) {
    throw new Error(`${selector} is missing from index.html`);
  }
  return element;
}

beforeEach(() => {
  const parsed = new DOMParser().parseFromString(page, 'text/html');
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
});

describe('landing page', () => {
  it('has one main heading and no skipped levels', () => {
    const levels = [...document.querySelectorAll('h1, h2, h3')].map((heading) =>
      Number(heading.tagName.slice(1)),
    );
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, index) => {
      expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1);
    });
  });

  it('points links and icons at things that exist', () => {
    for (const link of document.querySelectorAll('[href^="#"]')) {
      find(link.getAttribute('href') ?? '');
    }
  });

  it('has valid structured data', () => {
    const data: unknown = JSON.parse(
      find('script[type="application/ld+json"]').textContent ?? '',
    );
    expect(data).toMatchObject({ '@context': 'https://schema.org' });
  });

  it('announces the platform buttons as unavailable', () => {
    const buttons = document.querySelectorAll('#download button');
    expect(buttons).toHaveLength(3);
    for (const button of buttons) {
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAccessibleDescription(/coming soon/);
    }
  });
});

describe('setUpMenu', () => {
  it('opens, and closes on a second click, Escape or a followed link', () => {
    const button = find('#menu');
    const nav = find('#nav');
    setUpMenu(button, nav);
    const expectOpen = (open: boolean): void => {
      expect(button).toHaveAttribute('aria-expanded', String(open));
      expect(nav.classList.contains('open')).toBe(open);
    };

    fireEvent.click(button);
    expectOpen(true);
    fireEvent.click(button);
    expectOpen(false);

    fireEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expectOpen(false);
    expect(button).toHaveFocus();

    fireEvent.click(button);
    fireEvent.click(find('#nav a'));
    expectOpen(false);
  });
});

describe('addEmbers', () => {
  it('adds them where screen readers do not look', () => {
    const scene = find('#scene');
    addEmbers(scene);
    expect(scene.querySelectorAll('i')).not.toHaveLength(0);
    expect(scene).toHaveAttribute('aria-hidden', 'true');
  });
});
