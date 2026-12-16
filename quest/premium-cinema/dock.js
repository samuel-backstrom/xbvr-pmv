import { isSaved, setFeaturedScene, setResults } from './cinema.js';
import { icon } from './icons.js';
import { scenes } from './scenes.js';
import { createSceneCriteria } from './scene-criteria.js';

const destinations = {
  scenes: {
    label: 'Scenes',
    icon: 'grid',
    includes: scene => !scene.hidden,
    emptyMessage: 'The scene library is empty.',
  },
  'continue-watching': {
    label: 'Continue Watching',
    icon: 'progress',
    includes: scene => !scene.hidden && !scene.watched && scene.progress > 0 && scene.progress < scene.duration,
    emptyMessage: 'Start watching a scene to find it here.',
  },
  'watch-later': {
    label: 'Watch Later',
    icon: 'bookmark',
    includes: scene => !scene.hidden && isSaved(scene.id),
    emptyMessage: 'Save a scene with Watch Later to build your queue.',
  },
  hidden: {
    label: 'Hidden',
    icon: 'hidden',
    includes: scene => scene.hidden,
    emptyMessage: 'There are no hidden scenes.',
  },
};

const dock = document.querySelector('[data-dock]');
let destination = 'scenes';
const buttons = new Map();

export function getDestination() {
  return destination;
}

export function getDestinationScenes() {
  return scenes.filter(destinations[destination].includes);
}

function showDestination() {
  const source = getDestinationScenes();
  const next = destination === 'scenes' ? criteria.apply(source) : source;
  const noMatches = destination === 'scenes' && criteria.isNarrowed() && next.length === 0;
  setResults(next, {
    emptyMessage: noMatches ? 'No scenes match your criteria.' : destinations[destination].emptyMessage,
    keepBackdrop: noMatches,
  });
  criteria.showRecovery(noMatches);
  return next;
}

function selectDestination(next) {
  if (next === destination) return;
  buttons.get(destination).removeAttribute('aria-current');
  destination = next;
  buttons.get(destination).setAttribute('aria-current', 'true');
  criteria.setVisible(destination === 'scenes');
  showDestination();
  document.dispatchEvent(new CustomEvent('cinema:destination', { detail: { destination } }));
}

for (const [id, entry] of Object.entries(destinations)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dock-button';
  button.innerHTML = icon(entry.icon) + '<span class="dock-label"></span>';
  button.querySelector('span').textContent = entry.label;
  button.addEventListener('click', () => selectDestination(id));
  buttons.set(id, button);
  dock.append(button);
}

buttons.get(destination).setAttribute('aria-current', 'true');

const criteria = createSceneCriteria(dock, () => {
  const next = showDestination();
  setFeaturedScene(next[0] ?? null);
});
showDestination();

document.addEventListener('cinema:bookmark', () => {
  if (destination === 'watch-later' || (destination === 'scenes' && criteria.usesBookmarks())) {
    showDestination();
  }
});
