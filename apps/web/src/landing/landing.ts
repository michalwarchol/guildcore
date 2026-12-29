const EMBERS = 36;

/** Opens and closes the links in the header on small screens. */
export function setUpMenu(button: HTMLElement, nav: HTMLElement): void {
  const isOpen = (): boolean => button.getAttribute('aria-expanded') === 'true';
  const setOpen = (open: boolean): void => {
    button.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('open', open);
  };

  button.addEventListener('click', () => setOpen(!isOpen()));
  nav.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) {
      setOpen(false);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isOpen()) {
      setOpen(false);
      button.focus();
    }
  });
}

/** Decoration only, so it stays out of the HTML. */
export function addEmbers(scene: HTMLElement): void {
  for (let i = 0; i < EMBERS; i++) {
    const ember = document.createElement('i');
    ember.style.left = `${(i * 37) % 95}%`;
    ember.style.top = `${35 + ((i * 17) % 65)}%`;
    ember.style.animationDelay = `${i * -0.37}s`;
    scene.append(ember);
  }
}

const button = document.getElementById('menu');
const nav = document.getElementById('nav');
if (button && nav) {
  setUpMenu(button, nav);
}
const scene = document.getElementById('scene');
if (scene) {
  addEmbers(scene);
}
