import { getFeaturedScene, isSaved, setFeaturedScene, toggleSaved } from './cinema.js';
import { cancelPreview, pointAtPreview } from './preview.js';
import { icon } from './icons.js';
import { formatDuration } from './scenes.js';

let pointTimer;

export function cancelScenePointing() {
  clearTimeout(pointTimer);
}

window.addEventListener('scroll', cancelScenePointing, { passive: true, capture: true });
for (const name of ['results', 'backtotop', 'sceneopen', 'playbackstart']) {
  document.addEventListener(`cinema:${name}`, cancelScenePointing);
}

export function createSceneCard(scene) {
  const card = document.createElement('article');
  card.className = 'scene-card';
  card.dataset.sceneId = scene.id;
  card.setAttribute('aria-label', scene.title);
  card.innerHTML = `
    <button class="scene-card-open" type="button">
      <img class="scene-card-art" alt="" loading="lazy" decoding="async">
      <span class="scene-card-caption">
        <span class="scene-card-title"></span>
        <span class="scene-card-meta">
          <span class="scene-card-duration"></span>
        </span>
      </span>
    </button>
    <button class="scene-card-save" type="button" title="Watch Later">${icon('bookmark')}</button>`;

  const open = card.querySelector('.scene-card-open');
  open.setAttribute('aria-label', 'Select ' + scene.title);
  open.setAttribute('aria-haspopup', 'dialog');
  open.querySelector('img').src = scene.artwork;
  open.querySelector('.scene-card-title').textContent = scene.title;
  open.querySelector('.scene-card-duration').textContent = formatDuration(scene.duration);
  if (scene.localFiles.length) {
    const local = document.createElement('span');
    local.setAttribute('role', 'img');
    local.setAttribute('aria-label', 'Local video');
    local.title = 'Local video';
    local.innerHTML = icon('file');
    open.querySelector('.scene-card-meta').append(local);
  }

  open.addEventListener('click', () => {
    setFeaturedScene(scene);
    open.dispatchEvent(new CustomEvent('cinema:sceneopen', {
      bubbles: true,
      detail: { scene, trigger: open },
    }));
  });

  const bookmark = card.querySelector('.scene-card-save');
  bookmark.setAttribute('aria-label', 'Watch Later for ' + scene.title);
  function stopPointing() {
    cancelScenePointing();
    cancelPreview(card);
  }

  bookmark.addEventListener('click', () => {
    stopPointing();
    toggleSaved(scene.id);
  });

  card.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    cancelScenePointing();
    pointTimer = setTimeout(() => setFeaturedScene(scene), 400);
    pointAtPreview(scene, card);
  });
  card.addEventListener('pointerleave', stopPointing);
  card.addEventListener('pointercancel', stopPointing);
  updateSceneCard(card, scene);
  return card;
}

export function updateSceneCard(card, scene) {
  const open = card.querySelector('.scene-card-open');
  open.setAttribute('aria-current', String(getFeaturedScene() === scene));
  card.querySelector('.scene-card-save').setAttribute('aria-pressed', String(isSaved(scene.id)));
}
