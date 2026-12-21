import { t } from '../shared/i18n';
import { captureLibraryThumbnail, createViewer } from './viewer';

export function setupModelLibrary(choose: (id?: string) => Promise<void>) {
  const dialog = document.querySelector<HTMLDialogElement>('#model-library')!;
  const search = document.querySelector<HTMLInputElement>('#model-search')!;
  const grid = document.getElementById('model-grid')!;
  const status = document.getElementById('library-status')!;
  const visible = new Set<HTMLButtonElement>();
  let busy = false;
  let session = 0;
  let loaded = false;

  // 同時間只載入一份模型，使用獨立畫布，佇列清空即釋放。
  async function drain() {
    if (busy) return;
    busy = true;
    let viewer: ReturnType<typeof createViewer> | undefined;
    try {
      for (const card of visible) {
        const current = () => dialog.open && !card.hidden && visible.has(card) && card.isConnected;
        if (!current()) { visible.delete(card); continue; }
        const id = card.value;
        const frame = card.querySelector('span')!;
        try {
          let source = await window.pet.getModelThumbnail(id);
          if (!current()) continue;
          const img = new Image();
          img.alt = '';
          if (typeof source === 'string') {
            img.src = source;
            try { await img.decode(); } catch {
              if (!current()) continue;
              source = await window.pet.getModelThumbnail(id, true);
            }
          }
          if (!current()) continue;
          if (!source) throw Error('MODEL_FORMAT');
          if (typeof source !== 'string') {
            viewer ??= createViewer({ transparent: true, container: document.createElement('div') });
            await viewer.loadFromBuffer(source);
            if (!current()) continue;
            img.src = captureLibraryThumbnail(viewer);
            await window.pet.saveModelThumbnail(id, img.src);
          }
          if (current()) frame.replaceChildren(img);
        } catch {
          if (!current()) continue;
          frame.textContent = t('library.invalid');
          card.disabled = true;
        }
        if (current()) {
          observer.unobserve(card);
          visible.delete(card);
        }
      }
    } finally {
      await viewer?.dispose();
      busy = false;
      if (visible.size && dialog.open) void drain();
    }
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const card = entry.target as HTMLButtonElement;
      if (entry.isIntersecting && !card.hidden && grid.contains(card)) visible.add(card);
      else visible.delete(card);
    }
    if (visible.size) void drain();
  }, { root: grid });

  function filter() {
    if (!loaded) return;
    const query = search.value.trim().toLowerCase();
    // 快速清除搜尋時，隱藏與重現可能發生在同一幀，重新觀察尚未完成的卡片。
    observer.disconnect();
    visible.clear();
    let matches = 0;
    for (const card of grid.querySelectorAll('button')) {
      card.hidden = !card.title.toLowerCase().includes(query);
      if (card.hidden) continue;
      matches++;
      if (!card.disabled && !card.querySelector('img')) observer.observe(card);
    }
    grid.scrollTop = 0;
    status.textContent = matches ? '' : t('library.empty');
  }

  search.addEventListener('input', filter);
  dialog.addEventListener('close', () => {
    session++;
    observer.disconnect();
    visible.clear();
    grid.replaceChildren();
    loaded = false;
  });
  document.getElementById('close-models')!.onclick = () => dialog.close();
  document.getElementById('library-file')!.onclick = () => {
    dialog.close();
    void choose();
  };
  document.getElementById('open-models')!.onclick = async () => {
    const run = ++session;
    status.textContent = t('common.loading');
    search.value = '';
    dialog.showModal();
    try {
      const rows = await window.pet.listLibraryModels();
      if (run !== session || !dialog.open) return;
      for (const { id, name, folder } of rows) {
        const card = document.createElement('button');
        card.value = id;
        card.title = folder ? folder + '/' + name : name;
        const frame = document.createElement('span');
        frame.textContent = 'VRM';
        const label = document.createElement('strong');
        label.textContent = name.replace(/\.vrm$/i, '');
        const dir = document.createElement('small');
        dir.textContent = folder || 'models';
        card.append(frame, label, dir);
        card.onclick = () => {
          dialog.close();
          void choose(id);
        };
        grid.append(card);
      }
      loaded = true;
      filter();
    } catch {
      if (run === session) status.textContent = t('library.failed');
    }
  };
}
