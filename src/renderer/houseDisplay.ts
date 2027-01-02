import type { HouseDisplays } from '../shared/houseDisplay';
import { t } from '../shared/i18n';

export function setupHouseDisplay(apply: (state: HouseDisplays) => void): () => void {
  const select = document.getElementById('house-display') as HTMLSelectElement;
  const map = document.getElementById('house-position')!;
  const fallback = document.getElementById('house-display-fallback')!;
  const error = document.getElementById('house-display-error')!;
  let state: HouseDisplays | null = null;

  function render(): void {
    if (!state) return;
    const { displays, selectedId } = state;
    const primary = displays.find(d => d.primary);
    const selected = displays.find(d => d.id === selectedId);
    const target = selected ?? primary;
    const offline = selectedId !== null && !selected;
    fallback.hidden = !offline;
    select.setAttribute('aria-describedby', offline ? fallback.id : 'house-display-note');
    const follow = t('settings.houseDisplayFollow');
    select.replaceChildren(new Option(primary?.label ? `${follow} · ${primary.label}` : follow, ''));
    displays.forEach((display, i) => {
      const name = display.label ? `${i + 1} · ${display.label}` : t('settings.houseDisplayNumber', { n: i + 1 });
      const label = display.primary ? `${name} (${t('settings.houseDisplayPrimary')})` : name;
      select.add(new Option(label, String(display.id)));
    });
    if (offline) {
      const option = new Option(t('settings.houseDisplayOffline'), String(selectedId));
      option.disabled = true;
      select.add(option);
    }
    select.value = selectedId === null ? '' : String(selectedId);
    select.title = select.selectedOptions[0]?.text ?? '';
    if (target && target.width > 0 && target.height > 0) {
      map.style.aspectRatio = `${target.width} / ${target.height}`;
      map.style.setProperty('--map-width', `${Math.min(176, 110 * target.width / target.height)}px`);
    }
  }

  async function update(id?: number | null): Promise<void> {
    select.disabled = true;
    error.hidden = true;
    try {
      const result = await (id === undefined ? window.pet.getHouseDisplays() : window.pet.setHouseDisplay(id));
      if (result) {
        state = result;
        apply(result);
      } else error.hidden = false;
    } catch {
      error.hidden = false;
    } finally {
      render();
      select.disabled = false;
    }
  }

  select.addEventListener('change', () => void update(select.value === '' ? null : Number(select.value)));
  window.pet.onHouseDisplays(next => {
    state = next;
    apply(next);
    render();
  });
  void update();
  return render;
}
