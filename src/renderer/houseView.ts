import { DEFAULT_HOUSE_VIEW, HOUSE_VIEW_LIMITS, sameHouseView, type HouseView } from '../shared/houseView';
import { t, type MessageKey } from '../shared/i18n';

const presets: { label: MessageKey; view: HouseView }[] = [
  { label: 'settings.houseViewOriginal', view: DEFAULT_HOUSE_VIEW },
  { label: 'settings.houseViewFront', view: { yaw: 0, tilt: 17 } },
  { label: 'settings.houseViewPets', view: { yaw: -5, tilt: 17 } },
  { label: 'settings.houseViewLeft', view: { yaw: -25, tilt: 15 } },
  { label: 'settings.houseViewRight', view: { yaw: 25, tilt: 15 } },
  { label: 'settings.houseViewGarden', view: { yaw: 0, tilt: 30 } },
];

function degrees(angle: number): string {
  return `${angle < 0 ? '−' : ''}${Math.abs(angle)}°`;
}

export function setupHouseView() {
  const group = document.getElementById('house-view') as HTMLFieldSetElement;
  const choices = document.getElementById('house-view-presets')!;
  const reset = document.getElementById('house-view-reset') as HTMLButtonElement;
  const error = document.getElementById('house-view-error')!;
  const axes = (['yaw', 'tilt'] as const).map(key => {
    const slider = document.getElementById('house-' + key) as HTMLInputElement;
    slider.min = String(HOUSE_VIEW_LIMITS[key].min);
    slider.max = String(HOUSE_VIEW_LIMITS[key].max);
    return { key, slider, output: document.getElementById(slider.id + '-value')! };
  });
  const buttons = presets.map(({ label, view }) => {
    const button = document.createElement('button');
    button.type = 'button';
    const title = document.createElement('span');
    title.dataset.i18n = label;
    title.textContent = t(label);
    const angles = document.createElement('small');
    angles.textContent = degrees(view.yaw) + ' / ' + degrees(view.tilt);
    button.append(title, angles);
    button.addEventListener('click', () => void save(view));
    choices.append(button);
    return { button, view };
  });
  let displayId = -1;
  let saved = DEFAULT_HOUSE_VIEW;
  let current = saved;
  let version = 0;
  let timer = 0;
  let previewing = false;
  let dragging = false;
  let ignoreDrag = false;

  function render(view: HouseView): void {
    current = view;
    for (const { key, slider, output } of axes) {
      slider.valueAsNumber = view[key];
      output.textContent = degrees(view[key]);
      slider.setAttribute('aria-valuetext', degrees(view[key]));
    }
    for (const choice of buttons) {
      choice.button.setAttribute('aria-pressed', String(sameHouseView(choice.view, view)));
    }
  }

  function endPreview(): void {
    window.clearTimeout(timer);
    timer = 0;
    previewing = false;
  }
  function cancel(): void {
    if (dragging) ignoreDrag = true;
    if (!previewing) return;
    endPreview();
    window.pet.previewHouseView(null, displayId);
    render(saved);
  }
  async function save(view: HouseView): Promise<void> {
    const request = ++version;
    endPreview();
    error.hidden = true;
    render(view);
    try {
      const result = await window.pet.setHouseView(view, displayId);
      if (request !== version) return;
      if (result) saved = result;
      else error.hidden = false;
    } catch {
      if (request !== version) return;
      error.hidden = false;
      if (!previewing) window.pet.previewHouseView(null, displayId);
    } finally {
      if (request === version && !previewing) render(saved);
    }
  }

  for (const { key, slider } of axes) {
    slider.addEventListener('pointerdown', () => { dragging = true; ignoreDrag = false; });
    slider.addEventListener('pointercancel', cancel);
    slider.addEventListener('keydown', event => {
      if (event.key === 'Escape') cancel();
    });
    slider.addEventListener('input', () => {
      if (ignoreDrag) { render(current); return; }
      previewing = true;
      render({ ...current, [key]: slider.valueAsNumber });
      if (!timer) timer = window.setTimeout(() => {
        timer = 0;
        window.pet.previewHouseView(current, displayId);
      }, 40);
    });
    slider.addEventListener('change', () => {
      if (ignoreDrag) { render(current); return; }
      void save({ ...current, [key]: slider.valueAsNumber });
    });
  }
  function endDrag(): void { dragging = ignoreDrag = false; }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  window.addEventListener('blur', () => { cancel(); endDrag(); });
  window.addEventListener('pagehide', cancel);
  reset.addEventListener('click', () => void save(DEFAULT_HOUSE_VIEW));
  return (id: number, view: HouseView) => {
    // 拔除螢幕時，舊拖曳直到放開前都不能寫入新螢幕。
    if (dragging) ignoreDrag = true;
    version++;
    endPreview();
    displayId = id;
    saved = view;
    error.hidden = true;
    group.disabled = reset.disabled = false;
    render(view);
  };
}
