import { isSaved } from './cinema.js';
import { isInProgress, scenes } from './scenes.js';
import { icon } from './icons.js';

function normalize(text) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const yes = 'yes';
const no = 'no';
const unique = values => [...new Set(values)].sort((a, b) => a.localeCompare(b));

const booleanFilters = [
  ['Availability', 'Has local video', 'No local video', scene => scene.localFiles.length > 0],
  ['Watched', 'Watched', 'Unwatched', scene => scene.watched],
  ['In Progress', 'In progress', 'Not in progress', isInProgress],
];

const sortOptions = [
  ['release', 'Newest release', (a, b) => b.releaseDate.localeCompare(a.releaseDate)],
  ['added', 'Recently added', (a, b) => b.addedAt.localeCompare(a.addedAt)],
  ['title', 'Title A–Z', (a, b) => a.title.localeCompare(b.title)],
  ['duration', 'Duration longest first', (a, b) => b.duration - a.duration],
];

export function createSceneCriteria(dock, onChange) {
  const summary = document.querySelector('[data-criteria-summary]');
  const recovery = document.querySelector('[data-criteria-reset]');
  const tools = document.createElement('div');
  tools.className = 'criteria-tools';
  dock.append(tools);

  const panels = [];
  function addPanel(label) {
    const control = makePanel(tools, label, () => {
      for (const other of panels) {
        if (other.panel !== control.panel) other.setOpen(false);
      }
    });
    panels.push(control);
    return control;
  }

  const search = document.createElement('input');
  search.type = 'search';
  search.setAttribute('aria-label', 'Search scenes');
  search.placeholder = 'Title, performer or studio';
  const clearSearch = action('Clear search');
  const searchControl = addPanel('Search');
  searchControl.panel.append(search, clearSearch);

  const filters = addPanel('Filters');
  const selectFilters = booleanFilters.map(([label, positive, negative, matches]) => ({
    ...addSelect(filters.panel, label, [[yes, positive], [no, negative]]),
    includes: (scene, value) => matches(scene) === (value === yes),
  }));
  const watchLater = addSelect(filters.panel, 'Watch Later', [[yes, 'Saved'], [no, 'Not saved']]);
  selectFilters.push({
    ...watchLater,
    includes: (scene, value) => isSaved(scene.id) === (value === yes),
  });
  const studios = unique(scenes.map(scene => scene.studio));
  selectFilters.push({
    ...addSelect(filters.panel, 'Studio', studios.map(studio => [studio, studio])),
    includes: (scene, value) => scene.studio === value,
  });
  const tags = addTags(filters.panel, unique(scenes.flatMap(scene => scene.tags)));
  const clearFilters = action('Clear filters');
  filters.panel.append(clearFilters);

  const sort = addPanel('Sort');
  const { select: order } = addSelect(sort.panel, 'Sort order', sortOptions, false);
  const comparators = new Map(sortOptions.map(([id, , compare]) => [id, compare]));

  function apply(source) {
    const query = normalize(search.value.trim());
    const selectedTags = tags.filter(tag => tag.checked).map(tag => tag.value);
    return source.filter(scene => {
      const fields = [scene.title, ...scene.performers, scene.studio];
      return fields.some(field => normalize(field).includes(query)) &&
        selectFilters.every(({ select, includes }) => !select.value || includes(scene, select.value)) &&
        selectedTags.every(tag => scene.tags.includes(tag));
    }).sort(comparators.get(order.value));
  }

  function activeFilters() {
    return [
      ...selectFilters.filter(({ select }) => select.value).map(({ label, select }) =>
        `${label}: ${select.selectedOptions[0].textContent}`),
      ...tags.filter(tag => tag.checked).map(tag => `Tag: ${tag.value}`),
    ];
  }

  function isNarrowed() {
    return Boolean(search.value.trim()) || activeFilters().length > 0;
  }

  function updateIndicators() {
    const query = search.value.trim();
    const active = activeFilters();
    setIndicator(searchControl.button, query);
    setIndicator(filters.button, active.join(' · '));
    const sortLabel = order.selectedOptions[0].textContent;
    sort.button.setAttribute('aria-description', sortLabel);
    sort.button.toggleAttribute('data-active', order.selectedIndex > 0);
    const values = [...active];
    if (query) values.unshift(`Search: ${query}`);
    if (values.length || order.selectedIndex > 0) values.push(`Sort: ${sortLabel}`);
    summary.replaceChildren(...values.map(value => {
      const item = document.createElement('li');
      item.textContent = value;
      return item;
    }));
    summary.hidden = tools.hidden || values.length === 0;
    clearSearch.disabled = !query;
    clearFilters.disabled = active.length === 0;
  }

  function change() {
    updateIndicators();
    onChange();
  }

  function resetFilters() {
    for (const { select } of selectFilters) select.value = '';
    for (const tag of tags) tag.checked = false;
  }

  updateIndicators();
  search.addEventListener('input', change);
  filters.panel.addEventListener('change', change);
  order.addEventListener('change', change);
  clearSearch.addEventListener('click', () => {
    search.value = '';
    change();
    search.focus();
  });
  clearFilters.addEventListener('click', () => {
    resetFilters();
    change();
    selectFilters[0].select.focus();
  });
  recovery.addEventListener('click', () => {
    search.value = '';
    resetFilters();
    change();
    searchControl.open();
  });

  return {
    apply,
    isNarrowed,
    usesBookmarks: () => Boolean(watchLater.select.value),
    setVisible(visible) {
      tools.hidden = !visible;
      summary.hidden = !visible || !summary.childElementCount;
      if (!visible) panels.forEach(control => control.setOpen(false));
    },
    showRecovery(visible) {
      recovery.hidden = !visible;
    },
  };
}

function action(label) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'button';
  button.textContent = label;
  return button;
}

function setIndicator(button, description) {
  button.toggleAttribute('data-active', Boolean(description));
  if (description) button.setAttribute('aria-description', description);
  else button.removeAttribute('aria-description');
}

function addSelect(panel, label, options, allowAny = true) {
  const field = document.createElement('label');
  field.className = 'criteria-field';
  field.textContent = label;
  const select = document.createElement('select');
  if (allowAny) select.append(new Option('Any', ''));
  select.append(...options.map(([value, name]) => new Option(name, value)));
  field.append(select);
  panel.append(field);
  return { label, select };
}

function addTags(panel, tags) {
  const field = document.createElement('fieldset');
  field.className = 'criteria-tags';
  const legend = document.createElement('legend');
  legend.textContent = 'Tags';
  field.append(legend);
  panel.append(field);
  return tags.map(tag => {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = tag;
    const label = document.createElement('label');
    label.append(input, tag);
    field.append(label);
    return input;
  });
}

function makePanel(tools, label, onOpen) {
  const id = label.toLowerCase();
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'dock-button';
  button.innerHTML = icon(id) + '<span class="dock-label"></span>';
  button.querySelector('span').textContent = label;
  button.setAttribute('aria-controls', `scene-${id}`);
  button.setAttribute('aria-expanded', 'false');

  const panel = document.createElement('section');
  panel.className = 'criteria-panel';
  panel.id = `scene-${id}`;
  panel.setAttribute('aria-label', label);
  panel.hidden = true;
  const header = document.createElement('header');
  const heading = document.createElement('h2');
  heading.textContent = label;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'button criteria-close';
  close.setAttribute('aria-label', `Close ${id}`);
  close.innerHTML = icon('x');
  header.append(heading, close);
  panel.append(header);
  tools.append(button, panel);

  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  function dismiss() {
    setOpen(false);
    button.focus();
  }

  function open() {
    onOpen();
    setOpen(true);
    panel.querySelector('input, select')?.focus();
  }

  button.addEventListener('click', () => panel.hidden ? open() : dismiss());
  close.addEventListener('click', dismiss);
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    dismiss();
  });
  return { button, panel, open, setOpen };
}
