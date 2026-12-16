import { openPlayback } from './cinema.js';
import { icon } from './icons.js';

const details = document.querySelector('[data-scene-details]');
const title = details.querySelector('h2');
const artwork = details.querySelector('.scene-details-art');
const description = details.querySelector('[data-scene-description]');
const performers = details.querySelector('[data-scene-performers]');
const tags = details.querySelector('[data-scene-tags]');
const rating = details.querySelector('[data-scene-rating]');
const files = details.querySelector('[data-scene-files]');
const play = details.querySelector('[data-play-sample]');
const unavailable = details.querySelector('[data-sample-unavailable]');
let scene;
let trigger;

play.insertAdjacentHTML('afterbegin', icon('play'));
play.addEventListener('click', () => openPlayback(scene));

document.addEventListener('cinema:sceneopen', event => {
  if (details.open) return;
  ({ scene, trigger } = event.detail);
  title.textContent = scene.title;
  artwork.src = scene.artwork;
  description.textContent = scene.description;
  performers.textContent = scene.performers.join(', ') || 'None listed';
  tags.textContent = scene.tags.join(', ') || 'None listed';
  rating.textContent = scene.rating == null ? 'Unrated' : `${scene.rating} / 5`;
  files.textContent = scene.localFiles.map(file => file.name).join(', ') || 'No local video files';
  play.hidden = !scene.playbackSrc;
  unavailable.hidden = Boolean(scene.playbackSrc);
  details.showModal();
  details.scrollTop = 0;
});

details.querySelector('[data-close-details]').addEventListener('click', () => details.close());
details.addEventListener('close', () => {
  if (details.open) return;
  trigger?.focus({ preventScroll: true });
  trigger = null;
  scene = null;
});
