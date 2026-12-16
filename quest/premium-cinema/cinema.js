import { icon } from './icons.js';
import { formatDuration, scenes } from './scenes.js';

const ambient = document.querySelector('[data-ambient]');
const artwork = document.querySelector('[data-artwork]');
const feature = document.querySelector('[data-feature]');
const featureText = feature.querySelector('[data-feature-text]');
const featureCopy = feature.querySelector('[data-feature-copy]');
const play = feature.querySelector('[data-play]');
const save = feature.querySelector('[data-save]');
const empty = document.querySelector('[data-cinema-empty]');
const playback = document.querySelector('[data-playback]');
const video = playback.querySelector('video');
const playbackError = playback.querySelector('[data-playback-error]');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const featureFadeDuration = 260;
const dateFormatter = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });

let results = scenes.filter(scene => !scene.hidden);
let featured = results[0];
const bookmarks = new Set(scenes.filter(scene => scene.saved).map(scene => scene.id));

function notify(name, detail) {
  document.dispatchEvent(new CustomEvent(`cinema:${name}`, { detail }));
}

export function getResults() {
  return results;
}

export function getFeaturedScene() {
  return featured;
}

export function setResults(next, { emptyMessage = 'No scenes to show.', keepBackdrop = false } = {}) {
  results = next;
  empty.textContent = emptyMessage;
  if (!results.includes(featured)) {
    setFeaturedScene(results[0] ?? null, { keepBackdrop });
  }
  notify('results', { scenes: results });
}

export function setFeaturedScene(scene, { keepBackdrop = false } = {}) {
  if (scene === featured || (scene && !results.includes(scene))) return;
  featured = scene;
  renderFeatured(keepBackdrop);
  notify('featured', { scene });
}

export function isSaved(id) {
  return bookmarks.has(id);
}

export function toggleSaved(id) {
  const saved = !isSaved(id);
  if (saved) bookmarks.add(id);
  else bookmarks.delete(id);
  updateSaveButton();
  notify('bookmark', { id, saved });
  return saved;
}

function updateSaveButton() {
  save.setAttribute('aria-pressed', String(Boolean(featured && isSaved(featured.id))));
}

function updateArtwork(container, src) {
  const previous = container.lastElementChild;
  for (const child of Array.from(container.children)) {
    if (child !== previous) child.remove();
  }
  const image = new Image();
  image.alt = '';
  image.src = src;
  container.append(image);
  if (previous && !reduceMotion.matches) {
    const fade = image.animate([{ opacity: 0 }, { opacity: 1 }], featureFadeDuration);
    fade.onfinish = () => previous.remove();
  } else {
    previous?.remove();
  }
}

function updateFeatureText() {
  const copy = featureCopy.content.firstElementChild.cloneNode(true);
  copy.querySelector('h1').textContent = featured.title;
  const metadata = copy.querySelector('ul');
  const release = dateFormatter.format(new Date(featured.releaseDate));
  const values = [featured.studio, featured.performers.join(', '), release, formatDuration(featured.duration)];
  metadata.replaceChildren(...values.map(value => {
    const item = document.createElement('li');
    item.textContent = value;
    return item;
  }));
  const previous = featureText.lastElementChild;
  featureText.replaceChildren(copy);
  if (previous && !reduceMotion.matches) {
    previous.classList.add('feature-text-outgoing');
    previous.querySelector('[data-title]').removeAttribute('data-title');
    previous.setAttribute('aria-hidden', 'true');
    featureText.prepend(previous);
    const fade = previous.animate([{ opacity: 1 }, { opacity: 0 }], featureFadeDuration);
    copy.animate([{ opacity: 0 }, { opacity: 1 }], featureFadeDuration);
    fade.onfinish = () => previous.remove();
  }
}

function renderFeatured(keepBackdrop = false) {
  feature.hidden = !featured;
  empty.hidden = Boolean(featured);
  if (!featured) {
    featureText.replaceChildren();
    if (!keepBackdrop) {
      artwork.replaceChildren();
      ambient.replaceChildren();
    }
    return;
  }

  updateFeatureText();
  play.hidden = !featured.playbackSrc;
  updateSaveButton();
  updateArtwork(artwork, featured.artwork);
  updateArtwork(ambient, featured.artwork);
}

export function openPlayback(scene) {
  if (!scene?.playbackSrc || playback.open) return;
  notify('playbackstart', { scene });
  playback.querySelector('h2').textContent = scene.title;
  playbackError.hidden = true;
  video.src = video.canPlayType('video/webm') ? scene.playbackSrc : 'assets/prism-motion-study.mp4';
  if (scene.progress) video.currentTime = scene.progress;
  playback.showModal();
  video.play().catch(() => {
    if (video.error) playbackError.hidden = false;
  });
}

playback.querySelector('[data-close-playback]').addEventListener('click', () => playback.close());
playback.addEventListener('close', () => {
  video.pause();
  video.removeAttribute('src');
  video.load();
});
video.addEventListener('error', () => { playbackError.hidden = false; });
play.innerHTML = icon('play') + 'Play';
save.innerHTML = icon('bookmark') + 'Watch Later';
play.addEventListener('click', () => openPlayback(featured));
save.addEventListener('click', () => toggleSaved(featured.id));

document.addEventListener('pointermove', event => {
  if (reduceMotion.matches || event.pointerType !== 'mouse') return;
  const x = event.clientX / window.innerWidth * 2 - 1;
  const y = event.clientY / window.innerHeight * 2 - 1;
  document.documentElement.style.setProperty('--pointer-x', x);
  document.documentElement.style.setProperty('--pointer-y', y);
});

renderFeatured();
