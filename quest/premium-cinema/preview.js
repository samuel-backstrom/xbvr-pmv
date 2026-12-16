const screen = document.querySelector('[data-screen]');
let pointedCard;
let timer;
let preview;

export function cancelPreview(card) {
  if (card && card !== pointedCard) return;
  pointedCard = undefined;
  clearTimeout(timer);
  if (!preview) return;
  preview.pause();
  preview.removeAttribute('src');
  preview.load();
  preview.remove();
  preview = undefined;
}

export function pointAtPreview(scene, card) {
  cancelPreview();
  if (!scene.previewSrc) return;
  pointedCard = card;
  timer = setTimeout(() => {
    if (!card.isConnected) return;

    const video = document.createElement('video');
    preview = video;
    video.className = 'scene-preview';
    video.hidden = true;
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    video.setAttribute('aria-hidden', 'true');
    video.addEventListener('playing', () => { video.hidden = false; }, { once: true });
    const restoreCover = () => {
      if (preview === video) cancelPreview();
    };
    video.addEventListener('error', restoreCover);
    if (card.closest('[data-gallery]')) card.querySelector('.scene-card-caption').before(video);
    else screen.append(video);
    video.src = scene.previewSrc;
    video.play().catch(restoreCover);
  }, 2000);
}

window.addEventListener('scroll', () => cancelPreview(), { passive: true, capture: true });
window.addEventListener('pagehide', () => cancelPreview());
for (const name of ['results', 'backtotop', 'sceneopen', 'playbackstart']) {
  document.addEventListener(`cinema:${name}`, () => cancelPreview());
}
