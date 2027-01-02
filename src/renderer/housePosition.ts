import { DEFAULT_HOUSE_POSITION, type HousePosition } from '../shared/housePosition';
import { houseScreenRatio } from '../shared/houseSize';
import { t } from '../shared/i18n';

const percent = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));

export function setupHousePosition(size: HTMLInputElement) {
  const map = document.getElementById('house-position')!;
  const marker = document.getElementById('house-marker')!;
  const output = document.getElementById('house-position-value')!;
  const error = document.getElementById('house-position-error')!;
  const reset = document.getElementById('house-position-reset') as HTMLButtonElement;
  const presets = document.getElementById('house-presets') as HTMLFieldSetElement;
  const buttons = Array.from(presets.querySelectorAll('button'), button => ({
    button, x: Number(button.dataset.x), y: Number(button.dataset.y),
  }));
  let saved = DEFAULT_HOUSE_POSITION;
  let current = saved;
  let displayId = -1;
  let revision = 0;
  let drag: { id: number; dx: number; dy: number } | null = null;

  function render(): void {
    const { x, y } = current;
    const scale = houseScreenRatio(size.valueAsNumber) * 100;
    marker.style.width = marker.style.height = `${scale}%`;
    marker.style.left = `${x}%`;
    marker.style.top = `${y}%`;
    marker.style.transform = `translate(-${x}%, -${y}%)`;
    let label = t('settings.housePositionValue', { x, y });
    for (const preset of buttons) {
      const selected = preset.x === x && preset.y === y;
      preset.button.setAttribute('aria-pressed', String(selected));
      if (selected) label = preset.button.textContent ?? label;
    }
    output.textContent = label;
  }

  async function update(value: HousePosition): Promise<void> {
    if (drag) return;
    const request = ++revision;
    reset.disabled = presets.disabled = true;
    error.hidden = true;
    try {
      const result = await window.pet.setHousePosition(value, displayId);
      if (request !== revision) return;
      if (result === null) error.hidden = false;
      else saved = result;
    } catch {
      if (request !== revision) return;
      error.hidden = false;
      window.pet.previewHousePosition(null, displayId);
    } finally {
      if (request === revision) {
        current = saved;
        render();
        reset.disabled = presets.disabled = false;
      }
    }
  }

  function preview(event: PointerEvent): void {
    if (drag?.id !== event.pointerId) return;
    const rect = map.getBoundingClientRect();
    const travel = 1 - houseScreenRatio(size.valueAsNumber);
    const x = percent((event.clientX - rect.left - drag.dx) / (rect.width * travel) * 100);
    const y = percent((event.clientY - rect.top - drag.dy) / (rect.height * travel) * 100);
    if (x === current.x && y === current.y) return;
    current = { x, y };
    render();
    window.pet.previewHousePosition(current, displayId);
  }

  function cancel(): void {
    if (!drag) return;
    const { id } = drag;
    drag = null;
    if (map.hasPointerCapture(id)) map.releasePointerCapture(id);
    current = saved;
    render();
    window.pet.previewHousePosition(null, displayId);
  }

  map.addEventListener('pointerdown', event => {
    if (presets.disabled || drag || event.button !== 0 || !event.isPrimary) return;
    map.focus({ preventScroll: true });
    map.setPointerCapture(event.pointerId);
    const rect = marker.getBoundingClientRect();
    // 抓住小屋時保留落點，點選空白處則讓小屋中心移到指標。
    const grab = marker.contains(event.target as Node);
    drag = {
      id: event.pointerId,
      dx: grab ? event.clientX - rect.left : rect.width / 2,
      dy: grab ? event.clientY - rect.top : rect.height / 2,
    };
    preview(event);
  });
  map.addEventListener('pointermove', preview);
  map.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    preview(event);
    drag = null;
    void update(current);
  });
  map.addEventListener('lostpointercapture', cancel);
  map.addEventListener('pointercancel', cancel);
  map.addEventListener('blur', cancel);
  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', cancel);
  map.addEventListener('keydown', event => {
    if (event.key === 'Escape') cancel();
    if (drag || presets.disabled) return;
    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
    if (!dx && !dy) return;
    event.preventDefault();
    void update({ x: percent(current.x + dx), y: percent(current.y + dy) });
  });
  for (const { button, x, y } of buttons) {
    button.addEventListener('click', () => void update({ x, y }));
  }
  reset.addEventListener('click', () => void update(DEFAULT_HOUSE_POSITION));
  function apply(id: number, position: HousePosition): void {
    cancel();
    revision++;
    displayId = id;
    current = saved = position;
    error.hidden = true;
    reset.disabled = presets.disabled = false;
  }
  return { render, apply };
}
