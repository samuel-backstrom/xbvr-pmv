export function isInProgress(scene) {
  return !scene.watched && scene.progress > 0 && scene.progress < scene.duration;
}

const sampleVideo = 'assets/prism-motion-study.webm';

const studies = [
  ['Prism Motion Study', 'Quasarvine Studio', ['Élodie Ångström'], 90, 1, ['Experimental', 'Light'], 'Refracted light and moving color in a short study of a glass prism.'],
  ['Paper Observatory', 'Cloudfen Studio', ['Élodie Ångström', 'Samira Bell'], 480, 2, ['Architecture', 'Experimental'], 'A handmade observatory model catches the last of the afternoon light.'],
  ['Fog at the Harbor', 'Northbank Studio', ['Mika Chen'], 1320, 3, ['Landscape', 'Night'], 'Boats and dock lights in the early-morning fog.'],
  ['The Garden After Rain', 'Fernlight Studio', ['Riley Hale'], 600, 4, ['Landscape', 'Nature'], 'A close view of wet foliage after a passing shower.'],
  ['Blue Hour Walk', 'Cloudfen Studio', ['Élodie Ångström'], 90, 5, ['Architecture', 'Night'], 'A walk through the city just before nightfall.'],
  ['A Compass on the Table', 'Nightglass Studio', ['Élodie Ångström'], 540, 6, ['Workshop', 'Light'], 'A brass compass catches a warm pool of light.'],
  ['The Quiet Workshop', 'Fernlight Studio', ['Riley Hale'], 1920, 7, ['Workshop'], 'An afternoon in a small woodshop.'],
  ['Light Through Glass', 'Quasarvine Studio', ['Élodie Ångström'], 300, 8, ['Experimental', 'Light'], 'Red and emerald reflections through a glass sculpture.'],
  ['Second Observatory', 'Cloudfen Studio', ['Mika Chen'], 600, 2, ['Architecture', 'Experimental'], 'A second look at the small campus observatory.'],
  ['Dock Lights', 'Northbank Studio', ['Élodie Ångström'], 420, 3, ['Landscape', 'Night'], 'Harbor reflections on a quiet evening.'],
  ['Fernlight', 'Fernlight Studio', ['Riley Hale'], 540, 4, ['Landscape', 'Nature'], 'Filtered light over a stand of ferns.'],
  ['North at Noon', 'Nightglass Studio', ['Élodie Ångström'], 840, 6, ['Workshop', 'Light'], 'A tabletop scene with the sun directly overhead.'],
  ['Hidden Lantern Archive', 'Nightglass Studio', ['Élodie Ångström'], 420, 9, ['Night', 'Light'], 'An antique lantern illuminates the shelves of a small archive.'],
];

const series = ['First Light', 'Field Notes', 'Late Winter', 'Long Shadows', 'Quiet Hours', 'Night Study'];

export const scenes = Array.from({ length: 78 }, (_, index) => {
  const study = index % studies.length;
  const collection = Math.floor(index / studies.length);
  const [name, studio, performers, duration, artwork, tags, description] = studies[study];
  const id = index + 1;
  const title = collection === 0 ? name : `${name} · ${series[collection]}`;
  const hasLocalFile = [0, 2, 4, 7].includes(study);
  const releaseDate = new Date(Date.UTC(2026, 0, 3 - index * 2)).toISOString().slice(0, 10);
  const addedAt = new Date(Date.UTC(2026, 2, 3 - (index * 19) % 79)).toISOString().slice(0, 10);

  return {
    id,
    title,
    studio,
    performers,
    releaseDate,
    addedAt,
    duration,
    artwork: `assets/artwork-${artwork}.webp`,
    tags,
    description,
    rating: [4, 5, 3, null][index % 4],
    hidden: study === 12,
    watched: study === 2 || study === 6,
    progress: study === 4 ? 29 : 0,
    saved: index === 1 || index === 7,
    localFiles: hasLocalFile ? [{ name: `${name}.webm`, src: sampleVideo }] : [],
    playbackSrc: hasLocalFile || study === 9 ? sampleVideo : null,
    previewSrc: [0, 7, 9].includes(study) ? sampleVideo : null,
  };
});

export function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`;
}
