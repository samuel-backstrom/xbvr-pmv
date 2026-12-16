import { getFeaturedScene, getResults } from './cinema.js';
import { icon } from './icons.js';
import { cancelScenePointing, createSceneCard, updateSceneCard } from './scene-card.js';

const strip = document.querySelector('[data-filmstrip]');
const track = strip.querySelector('.filmstrip-track');
const previous = strip.querySelector('[data-filmstrip-previous]');
const next = strip.querySelector('[data-filmstrip-next]');
let cards = [];

previous.innerHTML = icon('left');
next.innerHTML = icon('right');

function step(direction) {
  cancelScenePointing();
  const width = cards[0]?.card.offsetWidth ?? 0;
  track.scrollBy({ left: direction * Math.max(width, track.clientWidth - width) });
}

function updateCurve() {
  const midpoint = track.clientWidth / 2;
  const center = track.scrollLeft + midpoint;
  for (const { card } of cards) {
    const offset = (card.offsetLeft + card.offsetWidth / 2 - center) / (midpoint || 1);
    const position = Math.max(-1, Math.min(1, offset));
    card.style.setProperty('--tilt', `${-25 * position}deg`);
    card.style.setProperty('--dip', `${23 * position ** 2}px`);
  }
  previous.disabled = track.scrollLeft <= 1;
  next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
}

function render() {
  strip.hidden = getResults().length === 0;
  cards = getResults().map(scene => ({
    scene,
    card: createSceneCard(scene),
  }));
  track.replaceChildren(...cards.map(({ card }) => card));
  track.scrollLeft = 0;
  updateCurve();
}

function updateCards() {
  for (const { card, scene } of cards) updateSceneCard(card, scene);
}

track.addEventListener('scroll', updateCurve, { passive: true });

strip.addEventListener('keydown', event => {
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!direction) return;
  event.preventDefault();
  step(direction);
});

previous.addEventListener('click', () => step(-1));
next.addEventListener('click', () => step(1));
document.addEventListener('cinema:results', render);
document.addEventListener('cinema:featured', updateCards);
document.addEventListener('cinema:bookmark', updateCards);
document.addEventListener('cinema:backtotop', () => {
  const selected = cards.find(({ scene }) => scene === getFeaturedScene())?.card;
  if (selected) {
    track.scrollTo({
      left: selected.offsetLeft + (selected.offsetWidth - track.clientWidth) / 2,
      behavior: 'instant',
    });
  }
});
new ResizeObserver(updateCurve).observe(track);
render();
