import { rolePanel } from './rolePanel';
import { setupModelLibrary } from './modelLibrary';
import { createSettingsPreview } from './settingsPreview';
import { isAgentKind } from '../shared/agentEvents';
import { appDialog } from './appDialog';
import { DEFAULT_LIGHTING, DEFAULT_SWAY, type Lighting, type Sway } from './viewer';
import type { AppearanceChange, AgentKind, AgentModelInfo, PetProfile, PetState, WardrobeItem } from '../preload/index';
import { groupPetsByWorkspace } from '../shared/petGroups';
import { setLocale, t, type Locale } from '../shared/i18n';
import { applyI18nDom } from './i18nDom';

const DEFAULT_STATE: PetState = { x: 0, y: 0, z: 0, rotY: 0, camZ: 5 };
const el = (id: string): HTMLElement => document.getElementById(id)!;
const input = (id: string): HTMLInputElement => el(id) as HTMLInputElement;

let profiles: PetProfile[] = [];
let selectedPetId = '';
let lighting: Lighting = { ...DEFAULT_LIGHTING };
let sway: Sway = { ...DEFAULT_SWAY };
let petState: PetState = { ...DEFAULT_STATE };
let wardrobeStates: Record<string, boolean> = {};

let candidate: { token: string; path: string; ready: boolean } | null = null;
let savedMaterials: WardrobeItem[] = [];
let playing: string | null = null;
function showModel(path?: string): void {
  el('character-model-name').textContent = path?.split(/[\/]/).filter(Boolean).pop() ?? t('settings.defaultCharacterModel');
  const field = input('character-model-path');
  field.value = path ?? t('settings.defaultCharacterModel');
  field.title = field.value;
  field.scrollLeft = 0;
}

function motionStatus(file: string | null, error = false): void {
  playing = file;
  el('stop-preview').hidden = !file;
  for (const button of document.querySelectorAll<HTMLButtonElement>('#idle-motions button')) {
    button.setAttribute('aria-pressed', String(button.dataset.file === file));
  }
  if (error) void appDialog({ message: t('settings.motionFailed'), buttons: [t('settings.ok')], cancelId: 0 });
}

const preview = createSettingsPreview(el('preview'), el('preview-status'), (token, items) => {
  if (candidate?.token !== token) return;
  if (!items) {
    candidate = null;
    showModel(selectedProfile()?.vrmPath);
    renderWardrobe(savedMaterials);
    render();
    void appDialog({ message: t('settings.loadFailed'), buttons: [t('settings.ok')], cancelId: 0 });
    return;
  }
  candidate.ready = true;
  renderWardrobe(items);
  render();
}, motionStatus);
el('stop-preview').addEventListener('click', preview.stop);
let base: AppearanceChange['base'] | null = null;
let materials: WardrobeItem[] = [];
let highlight: string | null = null;
let saving = false;
let confirming = false;
let failed = false;

function resetDraft(profile: PetProfile): void {
  const { id, characterId, characterRevision, vrmPath } = profile;
  candidate = null;
  showModel(vrmPath);
  sway = { ...DEFAULT_SWAY, ...profile.sway };
  base = { id, characterId, characterRevision, vrmPath, sway: profile.sway, lighting: profile.lighting, wardrobe: profile.wardrobe };
  lighting = { ...DEFAULT_LIGHTING, ...profile.lighting };
  wardrobeStates = { ...profile.wardrobe };
  highlight = null;
  failed = false;
}

function changes(): AppearanceChange | null {
  if (!base) return null;
  const saved = { ...DEFAULT_LIGHTING, ...base.lighting };
  const lightChanged = (Object.keys(saved) as (keyof Lighting)[]).some(k => saved[k] !== lighting[k]);
  const entries = Object.entries(wardrobeStates).filter(([k, value]) => value !== (base?.wardrobe?.[k] !== false));
  const savedSway = { ...DEFAULT_SWAY, ...base.sway };
  const swayChanged = SWAY_KEYS.some(key => savedSway[key] !== sway[key]);
  if (!candidate && !swayChanged && !lightChanged && !entries.length) return null;
  return { base, modelToken: candidate?.token, sway: swayChanged ? sway : undefined, lighting: lightChanged ? lighting : undefined, wardrobe: entries.length ? Object.fromEntries(entries) : undefined };
}

let guarded = false;
function guardDraft(): void {
  const dirty = rolePanel.dirty() || !!changes();
  if (guarded === dirty) return;
  guarded = dirty;
  window.pet.guardAppearance(dirty);
}

function refreshPreview(): void {
  const dirty = !!changes();
  guardDraft();
  el('draft-actions').hidden = !dirty;
  el('draft-message').textContent = t(failed ? 'settings.applyFailed' : 'settings.draft');
  (el('apply-appearance') as HTMLButtonElement).disabled = !!candidate && !candidate.ready;
  preview.update({ profile: selectedProfile(), modelToken: candidate?.token, sway, lighting, wardrobe: wardrobeStates, highlight });
}

function discard(): void {
  const profile = selectedProfile();
  if (profile) resetDraft(profile);
  else {
    base = null;
    selectedPetId = profiles[0]?.id ?? '';
    void loadSelectedPet(true);
  }
  renderWardrobe(savedMaterials);
  render();
}

async function applyDraft(): Promise<boolean> {
  const change = changes();
  if (!change) return true;
  if (saving || (candidate && !candidate.ready)) return false;
  saving = true;
  el('panel').inert = true;
  try {
    const result = await window.pet.applyAppearance(change);
    if (!result || selectedPetId !== result.id) return false;
    profiles = profiles.map(p => p.id === result.id ? result : p);
    resetDraft(result);
    renderWardrobe(materials);
    return true;
  } catch {
    return false;
  } finally {
    saving = false;
    el('panel').inert = false;
    failed = !!changes();
    render();
  }
}

async function confirmDraft(): Promise<boolean> {
  if (saving || confirming) return false;
  confirming = true;
  try {
    if (!await rolePanel.confirmLeave()) return false;
    if (!changes()) return true;
    const choice = await appDialog({ message: t('settings.confirmDraft'),
      buttons: [t('quit.cancel'), t('settings.discardDraft'), t('settings.applyContinue')], cancelId: 0 });
    if (choice === 2) return await applyDraft();
    if (choice === 1) discard();
    return choice === 1;
  } finally { confirming = false; }
}

el('apply-appearance').addEventListener('click', () => void applyDraft());
el('cancel-appearance').addEventListener('click', discard);
rolePanel.onDraftChange(guardDraft);
window.pet.onSettingsClose(confirmDraft);
// Electron 的 window.close() 會略過原生視窗的 close 事件。僅在設定頁攔截這個入口。
const closeSettings = window.close.bind(window);
window.close = () => {
  if (!guarded) return closeSettings();
  void confirmDraft().then(approved => {
    if (approved && !guarded) closeSettings();
  });
};

window.pet.onModelRequest(async id => id !== selectedPetId || await confirmDraft());

function selectedProfile(): PetProfile | null {
  return profiles.find((profile) => profile.id === selectedPetId) ?? null;
}

/* ---------- 分頁 ---------- */
async function activateTab(name: string): Promise<void> {
  if (name === 'subagents') {
    name = 'project';
    rolePanel.expand();
  }
  if (!document.getElementById(`tab-${name}`)) return;
  if (name !== 'project' && el('tab-project').classList.contains('active') && !await rolePanel.confirmLeave()) return;
  document.querySelectorAll('#tabs button').forEach((button) => {
    button.classList.toggle('active', (button as HTMLButtonElement).dataset['tab'] === name);
  });
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.remove('active'));
  el(`tab-${name}`).classList.add('active');
  el('settings-content').scrollTop = 0;
  if (name !== 'appearance' && highlight) {
    highlight = null;
    renderWardrobe(materials);
  }
  el('character-header').hidden = name !== 'char';
  if (name !== 'motion' && playing) preview.stop();
  el('preview').hidden = name === 'project';
  refreshPreview();
  el('reset').hidden = name === 'project' || name === 'motion'; // 重置只作用於光影/角色參數
}

for (const button of document.querySelectorAll<HTMLButtonElement>('#tabs button')) {
  button.addEventListener('click', () => activateTab(button.dataset['tab']!));
}
const initialTab = new URLSearchParams(location.search).get('tab') ?? 'light';
window.pet.onSwitchTab(activateTab);

/* ---------- 寵物選擇與工作設定 ---------- */
function renderPetSelector(): void {
  const select = el('pet-select') as HTMLSelectElement;
  select.innerHTML = '';
  for (const group of groupPetsByWorkspace(profiles)) {
    const options = document.createElement('optgroup');
    options.label = `📁 ${group.name}`;
    for (const profile of group.pets) {
      const option = document.createElement('option');
      option.value = profile.id;
      option.textContent = `${profile.enabled ? '' : t('common.restingPrefix')}${profile.name}`;
      options.appendChild(option);
    }
    select.appendChild(options);
  }
  select.value = selectedPetId;
  (el('remove-pet') as HTMLButtonElement).disabled = profiles.length <= 1;
}

/* 角色設定(個性):自由文字,注入 agent 對話的 system prompt(claude 逐 turn;codex 注入既有 thread)。
 * 輸入即存+ 失焦/切視窗立即補存——設定面板是獨立視窗,改完直接點回桌寵
 * 不會觸發頁面內 blur,原本只掛 change 事件會漏存。 */
const personaEl = el('pet-persona') as HTMLTextAreaElement;
let displayedCharacter = '';
let displayedPet = '';
let displayedRevision = 0;
async function savePersona(): Promise<void> {
  const profile = selectedProfile();
  if (!profile?.enabled || !profile.characterReady || (profile.persona ?? '') === personaEl.value) return;
  await window.pet.updatePetMeta(profile.id, { persona: personaEl.value }, profile.characterId);
}
// 語系或字型變更時，讓摘要左緣跟著模型庫按鈕移動。
new ResizeObserver(([entry]) => {
  if (entry.contentRect.width) {
    el('persona-summary').style.setProperty('--model-actions-width', `${entry.contentRect.width}px`);
  }
}).observe(el('model-actions'));

const personaCharacters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

function renderPersonaSummary(): void {
  const firstLine = personaEl.value.split('\n', 1)[0] ?? '';
  let count = 0;
  let summary = '';
  for (const { segment } of personaCharacters.segment(firstLine)) {
    summary += segment;
    if (++count === 14) break;
  }
  el('persona-summary').textContent = summary;
}

personaEl.addEventListener('input', () => {
  renderPersonaSummary();
  void savePersona();
});
personaEl.addEventListener('blur', () => void savePersona());
window.addEventListener('blur', () => void savePersona());

/** 下拉選擇只試播，按下「設為預設」才更新桌寵。 */
let motionList: string[] | null = null;

const poseSelect = el('default-pose') as HTMLSelectElement;

function showPoseSelection(): void {
  const label = el('pose-selection');
  label.textContent = poseSelect.selectedOptions[0]?.text ?? t('common.none');
  label.title = label.textContent;
}

async function renderDefaultPose(): Promise<void> {
  motionList ??= await window.pet.getMotionList();
  const current = selectedProfile()?.defaultPose ?? '';
  poseSelect.innerHTML = '';
  poseSelect.append(new Option(t('common.none'), ''));
  for (const file of motionList) poseSelect.append(new Option(file.replace(/\.vrma$/i, ''), file));
  if (current && !motionList.includes(current)) poseSelect.append(new Option(t('settings.fileMissing', { name: current }), current));
  poseSelect.value = current;
  showPoseSelection();
}

/** 待機動作勾選清單(動作分頁):勾選的動作由 main 以隨機間隔播放;逐寵儲存。 */
async function renderIdleMotions(): Promise<void> {
  const box = el('idle-motions');
  motionList ??= await window.pet.getMotionList();
  const selected = new Set(selectedProfile()?.idleMotions ?? []);
  box.innerHTML = '';
  if (!motionList.length) {
    box.innerHTML = `<span class="empty">${t('settings.motionsEmpty')}</span>`;
    return;
  }
  for (const file of motionList) {
    const label = document.createElement('div');
    label.className = 'motion-item';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selected.has(file);
    checkbox.addEventListener('change', () => {
      const profile = selectedProfile();
      if (!profile) return;
      const current = new Set(profile.idleMotions ?? []);
      if (checkbox.checked) current.add(file);
      else current.delete(file);
      profile.idleMotions = [...current]; // 本地同步,連續勾選不被廣播回寫蓋掉
      void window.pet.updatePetMeta(profile.id, { idleMotions: profile.idleMotions });
    });
    const name = file.replace(/\.vrma$/i, '');
    checkbox.setAttribute('aria-label', name);
    const play = document.createElement('button');
    play.dataset.file = file;
    play.setAttribute('aria-pressed', String(file === playing));
    play.textContent = '▶ ' + name;
    play.title = t('settings.tryMotion');
    play.addEventListener('click', () => void preview.play(file));
    label.append(checkbox, play);
    box.append(label);
  }
}

function previewPose(): void {
  void preview.play(poseSelect.value, true);
}
poseSelect.addEventListener('change', () => {
  showPoseSelection();
  previewPose();
});
el('preview-pose').addEventListener('click', previewPose);
el('preview-pose-quick').addEventListener('click', previewPose);
el('save-pose').addEventListener('click', () => {
  const profile = selectedProfile();
  if (!profile) return;
  window.pet.setDefaultPose(profile.id, poseSelect.value || null);
});

/** agy 不支援 ask(headless 無互動審批):選 agy 時禁用該選項,已選中則退回唯讀。 */
function syncPermissionOptions(): void {
  const permissionSelect = el('agent-permission') as HTMLSelectElement;
  const askOption = permissionSelect.querySelector('option[value="ask"]') as HTMLOptionElement | null;
  const isAgy = selectedKind() === 'agy';
  if (askOption) askOption.disabled = isAgy;
  if (isAgy && permissionSelect.value === 'ask') permissionSelect.value = 'readonly';
}

const quickFields = Array.from(document.querySelectorAll<HTMLSelectElement>('#agent-summary select'), quick => {
  const field = el(quick.dataset['field']!) as HTMLSelectElement;
  quick.addEventListener('change', () => {
    field.value = quick.value;
    field.dispatchEvent(new Event('change'));
    quick.value = field.value;
  });
  if (field.id === 'agent-model') {
    quick.addEventListener('pointerdown', refreshAgentModels);
    quick.addEventListener('keydown', event => {
      if (!quick.matches(':open') && ['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) refreshAgentModels();
    });
  }
  return { quick, field };
});

function renderAgentSummary(): void {
  const permissions = new Map([
    ['readonly', t('bubble.permReadonly')], ['plan', t('bubble.permPlan')],
    ['ask', t('bubble.permAsk')], ['auto', t('bubble.permAuto')],
  ]);
  for (const { quick, field } of quickFields) {
    // 更新清單時保留已開啟選單的鍵盤焦點。
    Array.from(field.options).forEach((option, index) => {
      let label = option.text;
      if (field.id === 'agent-permission') label = permissions.get(option.value) ?? label;
      if (field.id === 'agent-model' && !option.value) label = t('bubble.modelDefault');
      if (field.id === 'agent-effort' && !option.value) label = t('bubble.effortDefault');
      const item = quick.options[index] ?? new Option();
      item.value = option.value;
      item.text = label;
      item.disabled = option.disabled;
      if (!item.parentElement) quick.add(item);
    });
    quick.length = field.length;
    quick.value = field.value;
    quick.title = quick.selectedOptions[0]?.text ?? '';
  }
}

function renderWorkSettings(): void {
  const profile = selectedProfile();
  rolePanel.bind(profile);
  input('pet-name').value = profile?.name ?? '';
  (el('agent-kind') as HTMLSelectElement).value = profile?.agent?.kind ?? 'codex';
  (el('agent-permission') as HTMLSelectElement).value = profile?.agent?.permission ?? 'readonly';
  syncPermissionOptions();
  // 開啟設定或管理子代理僅使用快取，不啟動模型服務。
  void renderAgentModelOptions(profile?.agent?.model ?? '', profile?.agent?.effort ?? '', false);
  input('agent-session-id').value = profile?.agent?.sessionId ?? '';
  el('pet-enabled-toggle').textContent = profile?.enabled !== false
    ? t('settings.rest')
    : t('settings.wake');
  const path = el('workspace-path');
  path.textContent = profile?.workspacePath ?? t('settings.noWorkspace');
  path.classList.toggle('empty', !profile?.workspacePath);
  (el('open-workspace') as HTMLButtonElement).disabled = !profile?.workspacePath;
  const projects = el('project-select') as HTMLSelectElement;
  projects.replaceChildren(...(profile?.projects ?? []).map((project) => {
    const option = document.createElement('option'); option.value = project.workspacePath; option.textContent = project.workspacePath;
    option.selected = project.workspacePath === profile?.workspacePath; return option;
  }));
  const folderName = (value?: string) => value?.split(/[\\/]/).filter(Boolean).pop() || value || t('common.none');
  el('project-folder-name').textContent = folderName(projects.value);
  el('workspace-folder-name').textContent = folderName(profile?.workspacePath);
}

async function loadSelectedPet(notifyMain = true): Promise<void> {
  const profile = selectedProfile();
  if (!profile || notifyMain) preview.update({ profile: null, sway, lighting, wardrobe: wardrobeStates, highlight: null });
  if (!profile) return;
  if (notifyMain) {
    el('origin-xz').textContent = '▼';
    el('origin-yz').textContent = '🚶‍♀️';
    await window.pet.selectPet(profile.id);
  }
  if (selectedPetId !== profile.id || selectedProfile()?.characterId !== profile.characterId
    || selectedProfile()?.characterRevision !== profile.characterRevision) return;
  const switched = base?.id !== profile.id || base.characterId !== profile.characterId
    || base.characterRevision !== profile.characterRevision || base.vrmPath !== profile.vrmPath;
  if (switched && !saving) {
    highlight = null;
    savedMaterials = [];
    renderWardrobe([]);
    if (changes()) failed = true;
  }
  if (!changes()) resetDraft(profile);
  petState = { ...DEFAULT_STATE, ...(profile.state ?? {}) };

  renderPetSelector();
  renderWorkSettings();
  showModel(candidate?.path ?? profile.vrmPath);
  (el('open-models') as HTMLButtonElement).disabled = !profile.enabled || !profile.characterReady;
  (el('choose-vrm') as HTMLButtonElement).disabled = !profile.enabled && !profile.characterError;
  el('character-load-error').textContent = profile.characterError ? t('settings.loadFailed') : '';
  for (const action of ['import', 'export']) (el(`character-${action}`) as HTMLButtonElement).disabled = !profile.enabled || !profile.characterReady || !!profile.characterError;
  // 打字中(textarea 聚焦)不回寫——存檔廣播回來的 profiles 會蓋掉正在輸入的內容
  if (displayedPet !== profile.id || displayedCharacter !== (profile.characterId ?? '') || displayedRevision !== (profile.characterRevision ?? 0)) {
    personaEl.value = profile.persona ?? '';
  } else if (document.activeElement !== personaEl) personaEl.value = profile.persona ?? '';
  renderPersonaSummary();
  displayedPet = profile.id;
  displayedCharacter = profile.characterId ?? '';
  displayedRevision = profile.characterRevision ?? 0;
  setCharacterControlsEnabled(!!profile.enabled && !!profile.characterReady);
  void renderDefaultPose();
  void renderIdleMotions();
  render();
  const [savedState, wardrobe] = await Promise.all([
    window.pet.getState(profile.id),
    window.pet.getWardrobe(profile.id)
  ]);
  if (selectedPetId !== profile.id || selectedProfile()?.characterId !== profile.characterId
    || selectedProfile()?.characterRevision !== profile.characterRevision) return;
  petState = { ...DEFAULT_STATE, ...(savedState ?? {}) };
  savedMaterials = wardrobe.list;
  if (!candidate) renderWardrobe(savedMaterials);
  render();
}

function syncProfiles(next: PetProfile[], selectedFromMain: string): void {
  profiles = next;
  if (!profiles.some((profile) => profile.id === selectedPetId)) {
    if (changes()) {
      failed = true;
      refreshPreview();
      return;
    }
    selectedPetId = selectedFromMain;
  }
  if (!profiles.some((profile) => profile.id === selectedPetId)) selectedPetId = profiles[0]?.id ?? '';
  void loadSelectedPet(false);
}

(el('pet-select') as HTMLSelectElement).addEventListener('change', async (event) => {
  const select = event.currentTarget as HTMLSelectElement;
  const next = select.value;
  select.value = selectedPetId;
  if (next === selectedPetId || !await confirmDraft()) return;
  void savePersona();
  selectedPetId = next;
  void loadSelectedPet(true);
});

el('add-pet').addEventListener('click', async () => {
  if (!await confirmDraft()) return;
  const created = await window.pet.createPet();
  if (!created) return;
  selectedPetId = created.id;
  const collection = await window.pet.getPetCollection();
  syncProfiles(collection.pets, collection.selectedPetId);
  activateTab('subagents');
});

el('remove-pet').addEventListener('click', async () => {
  const profile = selectedProfile();
  if (!profile || profiles.length <= 1) return;
  if (await appDialog({ message: t('settings.removeConfirm', { name: profile.name }), buttons: [t('quit.cancel'), t('settings.removePet')], cancelId: 0 }) !== 1) return;
  if (!await confirmDraft()) return;
  if (!await window.pet.removePet(profile.id)) return;
  const collection = await window.pet.getPetCollection();
  selectedPetId = collection.selectedPetId;
  syncProfiles(collection.pets, collection.selectedPetId);
});

input('pet-name').addEventListener('change', async () => {
  const profile = selectedProfile();
  if (!profile) return;
  await window.pet.updatePetMeta(profile.id, { name: input('pet-name').value });
});

/** 各家模型清單快取(main 端另有一層;這層省 IPC)。 */
const modelLists: Partial<Record<AgentKind, AgentModelInfo[]>> = {};

function selectedKind(): AgentKind {
  const value = (el('agent-kind') as HTMLSelectElement).value;
  return isAgentKind(value) ? value : 'codex'; // 未知值退回 codex(與 bridge DEFAULT_KIND 一致)
}

/** 依所選模型重建力度選項(codex 由 model/list 逐模型回報,含 ultra;沒資料退回通用清單)。 */
function rebuildEffortOptions(keep: string): void {
  const effortSelect = el('agent-effort') as HTMLSelectElement;
  const list = modelLists[selectedKind()] ?? [];
  const model = list.find((m) => m.id === (el('agent-model') as HTMLSelectElement).value);
  const efforts = model?.efforts.length
    ? model.efforts
    : [...new Set(list.flatMap((m) => m.efforts))];
  const options = efforts.length ? efforts : ['low', 'medium', 'high', 'xhigh', 'max'];
  effortSelect.innerHTML = '';
  effortSelect.append(new Option(t('settings.effortDefault'), ''));
  for (const effort of options) effortSelect.append(new Option(effort, effort));
  effortSelect.value = options.includes(keep) ? keep : '';
}

/** 抓清單填模型下拉;清單還沒到手前先放目前值,避免面板空白。 */
let modelRequest = 0;
async function renderAgentModelOptions(keepModel: string, keepEffort: string, fetchList = true): Promise<void> {
  const request = ++modelRequest;
  const kind = selectedKind();
  const modelSelect = el('agent-model') as HTMLSelectElement;
  const fill = (list: AgentModelInfo[]): void => {
    modelSelect.innerHTML = '';
    modelSelect.append(new Option(t('settings.modelDefault'), ''));
    for (const m of list) modelSelect.append(new Option(m.isDefault ? t('settings.cliDefault', { model: m.label }) : m.label, m.id));
    if (keepModel && !list.some((m) => m.id === keepModel)) {
      modelSelect.append(new Option(t('settings.modelCustom', { model: keepModel }), keepModel));
    }
    modelSelect.value = keepModel;
    rebuildEffortOptions(keepEffort);
    renderAgentSummary();
  };
  fill(modelLists[kind] ?? []);
  if (!fetchList) {
    document.getElementById('agent-model-feedback')?.remove();
    return;
  }
  {
    const { list, status, code } = await window.pet.getAgentModelResult(kind);
    if (list.length) modelLists[kind] = list;
    if (request !== modelRequest || selectedKind() !== kind || modelSelect.value !== keepModel) return;
    let feedback = document.getElementById('agent-model-feedback');
    if (!feedback) {
      feedback = document.createElement('small');
      feedback.id = 'agent-model-feedback';
      feedback.setAttribute('role', 'status');
      modelSelect.after(feedback);
    }
    feedback.textContent = !code ? '' : `${t(status === 'cached' ? 'settings.modelsCached' : 'settings.modelsFailed')} (${code})`;
    fill(list);
  }
}

async function submitAgentBinding(): Promise<void> {
  renderAgentSummary();
  const profile = selectedProfile();
  if (!profile) return;
  const kind = selectedKind();
  const sessionId = input('agent-session-id').value.trim();
  const model = (el('agent-model') as HTMLSelectElement).value;
  const effort = (el('agent-effort') as HTMLSelectElement).value;
  const permissionValue = (el('agent-permission') as HTMLSelectElement).value;
  const permission = permissionValue === 'plan' || permissionValue === 'ask' || permissionValue === 'auto'
    ? permissionValue : undefined; // readonly = 不存欄位(預設值)
  await window.pet.updatePetMeta(profile.id, {
    agent: {
      kind,
      ...(sessionId ? { sessionId } : {}),
      ...(model ? { model } : {}),
      ...(effort ? { effort } : {}),
      ...(permission ? { permission } : {})
    }
  });
}

el('agent-kind').addEventListener('change', async () => {
  const kind = selectedKind();
  const previous = selectedProfile()?.agent?.kind ?? 'codex';
  const select = el('agent-kind') as HTMLSelectElement;
  select.value = previous;
  if (kind === previous || !await rolePanel.confirmLeave()) return;
  select.value = kind;
  // 換家:舊模型名對新家無效,模型/力度歸回預設再送出
  syncPermissionOptions();
  await renderAgentModelOptions('', '');
  await submitAgentBinding();
});
function refreshAgentModels(): void {
  void renderAgentModelOptions((el('agent-model') as HTMLSelectElement).value,
    (el('agent-effort') as HTMLSelectElement).value);
}
el('agent-model').addEventListener('focus', refreshAgentModels);
el('agent-model').addEventListener('change', () => {
  rebuildEffortOptions((el('agent-effort') as HTMLSelectElement).value);
  void submitAgentBinding();
});
el('agent-effort').addEventListener('change', () => void submitAgentBinding());
el('agent-permission').addEventListener('change', () => void submitAgentBinding());
input('agent-session-id').addEventListener('change', () => void submitAgentBinding());

/** 開新對話:與泡泡上的「新對話」鈕走同一條 main 端 IPC(清 sessionId + 關 bridge 舊 session)。 */
const quickSession = el('quick-session') as HTMLButtonElement;
quickSession.addEventListener('click', () => el('new-session').click());
el('new-session').addEventListener('click', () => {
  const profile = selectedProfile();
  const button = el('new-session') as HTMLButtonElement;
  if (!profile?.agent?.sessionId) return; // 本來就是新的,不用做事
  window.pet.newSession(profile.id);
  input('agent-session-id').value = '';
  quickSession.disabled = button.disabled = true;
  button.textContent = t('settings.newSessionDone');
  setTimeout(() => {
    quickSession.disabled = button.disabled = false;
    button.textContent = t('settings.newSession');
  }, 1600);
});

el('pet-enabled-toggle').addEventListener('click', async () => {
  const profile = selectedProfile();
  if (!profile) return;
  if (!await confirmDraft()) return;
  await savePersona();
  await window.pet.updatePetMeta(profile.id, { enabled: profile.enabled === false });
  // 按鈕文字由 onPetProfiles → syncProfiles → renderWorkSettings 自動更新
});

el('project-select').addEventListener('change', async () => {
  const profile = selectedProfile();
  if (!profile) return;
  const select = el('project-select') as HTMLSelectElement;
  const next = select.value;
  select.value = profile.workspacePath ?? '';
  if (next === profile.workspacePath || !await rolePanel.confirmLeave()) return;
  await savePersona();
  await window.pet.selectProject(profile.id, next);
});

el('open-workspace').addEventListener('click', async () => {
  const profile = selectedProfile();
  if (!profile?.workspacePath) return;
  const button = el('open-workspace') as HTMLButtonElement;
  button.disabled = true;
  try {
    const error = await window.pet.openWorkspace(profile.id);
    if (error) await appDialog({ message: t('settings.openFailed'), buttons: [t('settings.ok')], cancelId: 0 });
  } catch {
    await appDialog({ message: t('settings.openFailed'), buttons: [t('settings.ok')], cancelId: 0 });
  } finally {
    button.disabled = !selectedProfile()?.workspacePath;
  }
});

el('change-workspace').addEventListener('click', async () => {
  const profile = selectedProfile();
  if (!profile || !await rolePanel.confirmLeave()) return;
  const button = el('change-workspace') as HTMLButtonElement;
  button.disabled = true;
  try {
    await savePersona();
    await window.pet.chooseWorkspace(profile.id);
  } finally {
    button.disabled = false;
  }
});

/* 角色分頁:選擇 VRM 檔(對話框與載入由 main 處理,同 Tray 選單路徑) */
el('choose-vrm').addEventListener('click', () => void chooseVrm());
setupModelLibrary(chooseVrm);

async function chooseVrm(modelId?: string) {
  const id = selectedPetId;
  if (!await confirmDraft() || selectedPetId !== id) return;
  const profile = selectedProfile();
  if (!profile) return;
  const button = el('choose-vrm') as HTMLButtonElement;
  const library = el('open-models') as HTMLButtonElement;
  library.disabled = button.disabled = true;
  try {
    await savePersona();
    if (profile.characterError) {
      await window.pet.chooseVrmFile(profile.id);
      return;
    }
    if (!profile.enabled || !profile.characterReady) return;
    const model = await window.pet.pickPreviewModel(profile.id, profile.characterRevision ?? 0, modelId);
    if (!model || selectedPetId !== profile.id || selectedProfile()?.characterRevision !== profile.characterRevision) return;
    candidate = { ...model, ready: false };
    highlight = null;
    showModel(model.path);
    renderWardrobe([]);
    refreshPreview();
  } catch {
    await appDialog({ message: t('settings.loadFailed'), buttons: [t('settings.ok')], cancelId: 0 });
  } finally {
    button.disabled = false;
    library.disabled = !selectedProfile()?.enabled || !selectedProfile()?.characterReady;
  }
}

window.pet.onPetProfiles(syncProfiles);
window.pet.onSelectedPet(async (petId) => {
  if (!profiles.some((profile) => profile.id === petId)) return;
  if (petId === selectedPetId || confirming || saving) return;
  if (!await confirmDraft()) {
    await window.pet.selectPet(selectedPetId);
    return;
  }
  selectedPetId = petId;
  void loadSelectedPet(false);
});

/* ---------- 光源與晃動 ---------- */
/* 點光源是線性衰減(intensity/距離),光源拉遠時 2π 上限根本不夠亮——
 * 點光源模式把強度滑桿上限放大到 12π;切回平行光時上限復原並夾回(平行光 12π 會過曝)。 */
const DIR_INTENSITY_MAX = Math.PI * 2;
const POINT_INTENSITY_MAX = 500;

for (const button of document.querySelectorAll<HTMLButtonElement>('#ltype button')) {
  button.addEventListener('click', () => {
    if (!selectedPetId) return;
    lighting.type = button.dataset['t'] as 'directional' | 'point';
    if (lighting.type === 'directional' && lighting.directional > DIR_INTENSITY_MAX) {
      lighting.directional = DIR_INTENSITY_MAX;
    }
    render();
  });
}

const LIGHT_KEYS = ['ambient', 'directional', 'shade', 'temperature'] as const;
const NEUTRAL_TEMPERATURE = 6500; // 舊設定檔沒有 temperature 欄位時的中性白
/* 色溫滑桿方向:物理上 Kelvin 越小越暖,但影像工具的習慣是「左冷右暖」。
 * 存的值仍是實際 Kelvin(渲染端不變),只在滑桿位置上做鏡射。 */
const TEMP_MIRROR = 1800 + 12000; // 位置 ↔ Kelvin 的互轉常數(自身為反函數)
const mirrorTemp = (value: number): number => TEMP_MIRROR - value;
const SWAY_KEYS = ['hair', 'cloth', 'chest', 'tail'] as const;

for (const key of LIGHT_KEYS) {
  input(key).addEventListener('input', () => {
    if (!selectedPetId) return;
    const raw = Number(input(key).value);
    lighting[key] = key === 'temperature' ? mirrorTemp(raw) : raw;
    render();
  });
}
for (const key of SWAY_KEYS) {
  input(key).addEventListener('input', () => {
    if (!selectedPetId) return;
    sway[key] = Number(input(key).value);
    preview.sampleSway();
    render();
  });
}

/* ---------- 平面拖曳墊 ---------- */
interface PadSpec {
  element: HTMLElement;
  horizontalRange: [number, number];
  verticalRange: [number, number];
  getHorizontal: () => number;
  getVertical: () => number;
  set: (horizontal: number, vertical: number) => void;
}

const pads: PadSpec[] = [];
function makePad(spec: PadSpec): void {
  pads.push(spec);
  const drag = (event: PointerEvent): void => {
    if (!selectedPetId) return;
    const rect = spec.element.getBoundingClientRect();
    const horizontalFraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const verticalFraction = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    const horizontal = spec.horizontalRange[0] + horizontalFraction *
      (spec.horizontalRange[1] - spec.horizontalRange[0]);
    const vertical = spec.verticalRange[1] - verticalFraction *
      (spec.verticalRange[1] - spec.verticalRange[0]);
    spec.set(Math.round(horizontal * 100) / 100, Math.round(vertical * 100) / 100);
    render();
  };
  spec.element.addEventListener('pointerdown', (event) => {
    spec.element.setPointerCapture(event.pointerId);
    drag(event);
    const move = (next: PointerEvent): void => drag(next);
    const up = (): void => {
      spec.element.removeEventListener('pointermove', move);
      spec.element.removeEventListener('pointerup', up);
      spec.element.removeEventListener('pointercancel', up);
    };
    spec.element.addEventListener('pointermove', move);
    spec.element.addEventListener('pointerup', up);
    spec.element.addEventListener('pointercancel', up);
  });
}

makePad({
  element: el('light-xz'), horizontalRange: [-100, 100], verticalRange: [-100, 100],
  getHorizontal: () => lighting.x, getVertical: () => -lighting.z,
  set: (horizontal, vertical) => {
    lighting.x = horizontal; lighting.z = -vertical;
  }
});
makePad({
  element: el('light-yz'), horizontalRange: [-100, 100], verticalRange: [-100, 100],
  getHorizontal: () => lighting.z, getVertical: () => lighting.y,
  set: (horizontal, vertical) => {
    lighting.z = horizontal; lighting.y = vertical;
  }
});
let petStateSendTimer: number | null = null;
function sendPetStateThrottled(): void {
  if (petStateSendTimer !== null) return;
  petStateSendTimer = window.setTimeout(() => {
    petStateSendTimer = null;
    if (selectedPetId) window.pet.setPetState(selectedPetId, petState);
  }, 50);
}
makePad({
  element: el('pet-xy'), horizontalRange: [-6, 6], verticalRange: [-6, 6],
  getHorizontal: () => petState.x, getVertical: () => petState.y,
  set: (horizontal, vertical) => {
    petState.x = horizontal; petState.y = vertical;
    sendPetStateThrottled();
  }
});
makePad({
  element: el('pet-zy'), horizontalRange: [-4, 4], verticalRange: [-6, 6],
  getHorizontal: () => petState.z, getVertical: () => petState.y,
  set: (horizontal, vertical) => {
    petState.z = horizontal; petState.y = vertical;
    sendPetStateThrottled();
  }
});

/* ---------- 服裝 ---------- */
function wardrobeLabels(list: WardrobeItem[]): string[] {
  const names = new Map([
    ['tops', t('settings.tops')], ['bottoms', t('settings.bottoms')],
    ['shoes', t('settings.shoes')], ['hair', t('settings.hair')], ['cloth', t('settings.cloth')],
  ]);
  const totals = new Map<string, number>();
  const labels = list.map(({ label }) => {
    const name = label.replace(/[_\s]+/g, ' ').trim();
    const part = name.replace(/ \d+$/, '').toLowerCase();
    const text = names.get(part) ?? (name || label);
    totals.set(text, (totals.get(text) ?? 0) + 1);
    return text;
  });
  const positions = new Map<string, number>();
  return labels.map(label => {
    if (totals.get(label) === 1) return label;
    const index = (positions.get(label) ?? 0) + 1;
    positions.set(label, index);
    return `${label} #${index}`;
  });
}

function renderWardrobe(list: WardrobeItem[]): void {
  materials = list;
  const box = el('wardrobe');
  box.innerHTML = '';
  if (!list.length) {
    box.innerHTML = `<span class="empty">${t('settings.wardrobeEmpty')}</span>`;
    return;
  }
  const labels = wardrobeLabels(list);
  for (const [index, item] of list.entries()) {
    const label = document.createElement('div');
    label.className = 'material';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.setAttribute('aria-label', labels[index]);
    checkbox.checked = wardrobeStates[item.key] !== false;
    checkbox.addEventListener('change', () => {
      if (!selectedPetId) return;
      wardrobeStates[item.key] = checkbox.checked;
      highlight = null;
      box.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
      refreshPreview();
    });
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = labels[index];
    button.title = item.key;
    button.setAttribute('aria-pressed', String(highlight === item.key));
    button.addEventListener('click', () => {
      highlight = highlight === item.key ? null : item.key;
      box.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', String(highlight === item.key));
      refreshPreview();
    });
    label.append(checkbox, button);
    box.appendChild(label);
  }
}

window.pet.onWardrobeList((petId, list) => {
  if (petId !== selectedPetId) return;
  savedMaterials = list;
  if (!candidate) renderWardrobe(list);
});
window.pet.onAvatarIcons((petId, { top, side }) => {
  if (petId !== selectedPetId) return;
  el('origin-xz').innerHTML = `<img src="${top}" alt="">`;
  const sideOrigin = el('origin-yz');
  sideOrigin.classList.remove('origin-side');
  sideOrigin.innerHTML = `<img src="${side}" alt="">`;
});
window.pet.onState((petId, state) => {
  if (petId !== selectedPetId) return;
  petState = { ...DEFAULT_STATE, ...state };
  render();
});

/* ---------- 顯示與重置 ---------- */
/** render 以 rAF 合併:滑桿 input 與 pad pointermove 每發都叫,一幀最多重繪一次面板。 */
let renderQueued = false;
function render(): void {
  guardDraft();
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderNow();
  });
}
function renderNow(): void {
  refreshPreview();
  for (const button of document.querySelectorAll<HTMLButtonElement>('#ltype button')) {
    button.classList.toggle('active', button.dataset['t'] === lighting.type);
  }
  // 主光強度上限依光源類型切換(點光源要抵銷距離衰減,需要大得多的上限)
  input('directional').max = String(lighting.type === 'point' ? POINT_INTENSITY_MAX : DIR_INTENSITY_MAX);
  for (const key of LIGHT_KEYS) {
    const value = lighting[key] ?? (key === 'temperature' ? NEUTRAL_TEMPERATURE : 0);
    input(key).value = String(key === 'temperature' ? mirrorTemp(value) : value);
    el(`${key}-val`).textContent = key === 'shade'
      ? value.toFixed(2)
      : key === 'temperature'
        ? `${Math.round(value)} K` // 色溫用 K 表示,不套 π
        : key === 'directional' && lighting.type === 'point'
          ? value.toFixed(1) // 點光源上限 500,π 表示法會變 159π,直接顯示原始值
          : `${(value / Math.PI).toFixed(2)} π`;
  }
  for (const key of SWAY_KEYS) {
    input(key).value = String(sway[key]);
    el(`${key}-val`).textContent = `× ${sway[key].toFixed(2)}`;
  }
  for (const pad of pads) {
    const dot = pad.element.querySelector('.dot') as HTMLElement;
    const horizontal = (pad.getHorizontal() - pad.horizontalRange[0]) /
      (pad.horizontalRange[1] - pad.horizontalRange[0]);
    const vertical = (pad.verticalRange[1] - pad.getVertical()) /
      (pad.verticalRange[1] - pad.verticalRange[0]);
    dot.style.left = `${Math.min(100, Math.max(0, horizontal * 100))}%`;
    dot.style.top = `${Math.min(100, Math.max(0, vertical * 100))}%`;
  }
  el('lxz-val').textContent = `${lighting.x.toFixed(1)}, ${lighting.z.toFixed(1)}`;
  el('lyz-val').textContent = `${lighting.y.toFixed(1)}, ${lighting.z.toFixed(1)}`;
  el('pxy-val').textContent = `${petState.x.toFixed(1)}, ${petState.y.toFixed(1)}`;
  el('pzy-val').textContent = `${petState.z.toFixed(1)}, ${petState.y.toFixed(1)}`;
}

/* 逐區塊還原:調壞了不用全部重來(DESIGN-TODO §2)。 */
function wardrobeAllOn(): void {
  highlight = null;
  for (const item of materials) wardrobeStates[item.key] = true;
  renderWardrobe(materials);
}
function bindSectionReset(id: string, apply: () => void): void {
  el(id).addEventListener('click', () => {
    if (!selectedPetId) return;
    apply();
    render();
  });
}
bindSectionReset('reset-light', () => {
  const { type, ambient, directional, shade, temperature } = DEFAULT_LIGHTING;
  lighting = { ...lighting, type, ambient, directional, shade, temperature };
});
bindSectionReset('reset-light-pos', () => {
  lighting = { ...lighting, x: DEFAULT_LIGHTING.x, y: DEFAULT_LIGHTING.y, z: DEFAULT_LIGHTING.z };
});
bindSectionReset('reset-sway', () => {
  sway = { ...DEFAULT_SWAY };
});
bindSectionReset('reset-pet-pos', () => {
  petState = { ...DEFAULT_STATE };
  window.pet.setPetState(selectedPetId, petState);
});
bindSectionReset('reset-wardrobe', wardrobeAllOn);

el('reset').addEventListener('click', () => {
  if (!selectedPetId) return;
  lighting = { ...DEFAULT_LIGHTING };
  sway = { ...DEFAULT_SWAY };
  petState = { ...DEFAULT_STATE };
  window.pet.setPetState(selectedPetId, petState);
  wardrobeAllOn();
  render();
});

/* ---------- i18n:切換重繪(語言下拉在中控面板) ---------- */
window.pet.onLocale((next) => {
  setLocale(next as Locale);
  applyI18nDom();
  refreshCharacterErrors();
  refreshPreview();
  renderWardrobe(materials);
  // 動態文字含翻譯的區塊全部重繪;模型清單快取的 label 是舊語言,清掉重抓
  for (const key of Object.keys(modelLists) as AgentKind[]) delete modelLists[key];
  renderPetSelector();
  renderWorkSettings();
  void renderDefaultPose();
  void renderIdleMotions();
});

void window.pet.getLocale().then((locale) => {
  setLocale(locale as Locale);
  applyI18nDom();
  refreshCharacterErrors();
  return window.pet.getPetCollection();
}).then((collection) => {
  selectedPetId = collection.selectedPetId;
  syncProfiles(collection.pets, collection.selectedPetId);
});
activateTab(initialTab);
render();

// 儲存錯誤保留到成功寫入，重新開啟設定頁亦可讀回。
function refreshCharacterErrors(): void {
  el('character-load-error').textContent = selectedProfile()?.characterError ? t('settings.loadFailed') : '';
  el('character-storage-error').textContent = el('character-retry').hidden ? '' : t('settings.storageFailed');
}
function showStorageError(message: string): void {
  el('character-retry').hidden = !message;
  refreshCharacterErrors();
}
window.pet.onCharacterStorageError(showStorageError);
void window.pet.characterStorageStatus().then(showStorageError);
el('character-retry').addEventListener('click', async () => {
  showStorageError(await window.pet.retryCharacterStorage());
});
for (const action of ['import', 'export'] as const) {
  el(`character-${action}`).addEventListener('click', async () => {
    const profile = selectedProfile();
    if (!profile) return;
    await savePersona();
    if (action === 'import' && !await confirmDraft()) return;
    const result = await window.pet.characterFile(profile.id, action);
    if (!result.ok && !result.canceled) await appDialog({ message: t('settings.fileFailed'), buttons: [t('settings.ok')], cancelId: 0 });
  });
}

function setCharacterControlsEnabled(enabled: boolean): void {
  for (const id of ['pet-name', 'pet-persona', 'reset-light', 'reset-light-pos', 'reset-sway', 'reset-wardrobe', 'reset']) {
    (el(id) as HTMLInputElement | HTMLButtonElement).disabled = !enabled;
  }
  for (const fieldset of document.querySelectorAll<HTMLFieldSetElement>('.character-parameters')) fieldset.disabled = !enabled;
}
