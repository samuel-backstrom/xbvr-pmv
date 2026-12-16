import { getFeaturedScene, getResults, setFeaturedScene } from './cinema.js';
import { cancelPreview } from './preview.js';
import { icon } from './icons.js';
import { createSceneCard, updateSceneCard } from './scene-card.js';

const cinema = document.querySelector('[data-cinema]');
const gallery = document.querySelector('[data-gallery]');
const header = gallery.querySelector('.gallery-header');
const grid = gallery.querySelector('[data-gallery-grid]');
const end = gallery.querySelector('[data-gallery-end]');
const size = gallery.querySelector('[data-gallery-size]');
const top = document.querySelector('[data-gallery-top]');
const columnsBySize = { small: 7, medium: 5, large: 3 };
const batchSize = 21;
const preloadDistance = 180;
let cards = [];
let columns = columnsBySize[size.value];
let pointTimer;

top.insertAdjacentHTML('afterbegin', icon('up'));

function cancelPointing() {
  clearTimeout(pointTimer);
}

function pointAt(scene) {
  cancelPointing();
  pointTimer = setTimeout(() => setFeaturedScene(scene), 400);
}

function placeOnCurve(card, index) {
  const offset = (index % columns) / (columns - 1) * 2 - 1;
  card.style.setProperty('--tilt', `${-24 * offset}deg`);
  card.style.setProperty('--dip', `${14 * offset ** 2}px`);
}

function appendBatch() {
  const next = getResults().slice(cards.length, cards.length + batchSize);
  const added = next.map((scene, index) => {
    const card = createSceneCard(scene, { onPoint: pointAt, onLeave: cancelPointing });
    placeOnCurve(card, cards.length + index);
    return { scene, card };
  });
  cards.push(...added);
  grid.append(...added.map(({ card }) => card));
}

function loadNearEnd() {
  while (cards.length < getResults().length &&
         end.getBoundingClientRect().top <= window.innerHeight + preloadDistance) {
    appendBatch();
  }
  if (cards.length === getResults().length) observer.unobserve(end);
}

const observer = new IntersectionObserver(loadNearEnd, { rootMargin: `0px 0px ${preloadDistance}px` });

function render() {
  cancelPointing();
  observer.unobserve(end);
  gallery.hidden = getResults().length === 0;
  cards = [];
  grid.replaceChildren();
  if (gallery.hidden) return;
  appendBatch();
  if (cards.length < getResults().length) observer.observe(end);
}

function updateCards() {
  for (const { card, scene } of cards) updateSceneCard(card, scene);
}

function visibleAnchor() {
  const viewportTop = Math.max(0, header.getBoundingClientRect().bottom);
  const track = grid.parentElement.getBoundingClientRect();
  const visible = cards.filter(({ card }) => {
    const bounds = card.getBoundingClientRect();
    return bounds.bottom > viewportTop && bounds.top < window.innerHeight &&
      bounds.right > track.left && bounds.left < track.right;
  });
  return visible.find(({ scene }) => scene === getFeaturedScene()) ?? visible[0];
}

size.addEventListener('change', () => {
  cancelPointing();
  cancelPreview();
  const anchor = visibleAnchor()?.card;
  const previousY = anchor?.getBoundingClientRect().top;
  columns = columnsBySize[size.value];
  grid.style.setProperty('--columns', columns);
  cards.forEach(({ card }, index) => placeOnCurve(card, index));
  if (anchor) {
    anchor.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const targetY = Math.max(previousY, header.getBoundingClientRect().bottom + 8);
    window.scrollBy(0, anchor.getBoundingClientRect().top - targetY);
  }
  loadNearEnd();
});

gallery.addEventListener('focusin', event => {
  if (!event.target.matches('.scene-card-open:focus-visible')) return;
  const card = event.target.closest('.scene-card');
  setFeaturedScene(cards.find(entry => entry.card === card).scene);
});

window.addEventListener('scroll', () => {
  top.hidden = window.scrollY < 1;
}, { passive: true });

window.addEventListener('scrollend', () => {
  if (gallery.hidden || document.querySelector(':modal') || header.getBoundingClientRect().top > 11) return;
  const anchor = visibleAnchor();
  if (anchor) setFeaturedScene(anchor.scene);
});

top.addEventListener('click', () => {
  cancelPointing();
  window.scrollTo(0, 0);
  cinema.focus({ preventScroll: true });
  document.dispatchEvent(new CustomEvent('cinema:backtotop'));
});

document.addEventListener('cinema:results', () => {
  window.scrollTo(0, 0);
  render();
});
document.addEventListener('cinema:featured', updateCards);
document.addEventListener('cinema:bookmark', updateCards);
document.addEventListener('cinema:sceneopen', cancelPointing);
document.addEventListener('cinema:playbackstart', cancelPointing);
render();
