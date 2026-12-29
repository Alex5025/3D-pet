import type { PetProfile } from '../preload';
import type { RoleResult, RoleRequest, Selection } from '../shared/subagents';
import { t } from '../shared/i18n';
import { appDialog } from './appDialog';

const panel = document.querySelector<HTMLDetailsElement>('#roles')!;
const activeRoles = panel.querySelector('#roles-active')!;
const field = panel.querySelector('fieldset')!;
const status = panel.querySelector('[role=status]')!;
const preview = panel.querySelector('pre')!;
const list = panel.querySelector('#roles-list')!;
const search = panel.querySelector<HTMLInputElement>('#roles-search')!;
const enabled = panel.querySelector<HTMLInputElement>('#roles-on')!;
let target: Pick<RoleRequest, 'id' | 'workspace'> | undefined;
let saved: RoleResult | undefined;
let draft: Selection;
let sequence = 0;
let confirming = false;
let applying: Promise<boolean> | undefined;
let saveFailed = false;
let notify = () => {};
const reload = panel.querySelector<HTMLButtonElement>('#roles-reload')!;

function dirty(): boolean {
  if (!saved) return false;
  const original = saved.selection;
  if (draft.enabled !== original.enabled) return true;
  return draft.enabled && (Object.keys(draft.rules).length !== Object.keys(original.rules).length ||
    Object.entries(draft.rules).some(([name, rule]) => original.rules[name] !== rule));
}

async function confirmLeave(): Promise<boolean> {
  if (confirming || (saved && field.disabled && !applying)) return false;
  if (!applying && !dirty()) return true;
  confirming = true;
  const current = sequence;
  try {
    // 按下套用後立即關窗或切頁，沿用這次儲存結果，不重複詢問或送出。
    if (applying) return await applying;
    const choice = await appDialog({
      message: t(saveFailed ? 'roles.saveFailed' : 'roles.confirmDraft'),
      detail: saveFailed ? t('roles.error') : undefined,
      buttons: [t('quit.cancel'), t('settings.discardDraft'), t('settings.applyContinue')], cancelId: 0,
    });
    if (current !== sequence) return false;
    if (choice === 2) return await request('save');
    if (choice === 1) restore();
    return choice === 1;
  } finally { confirming = false; }
}

function changed() {
  saveFailed = false;
  status.setAttribute('role', 'status');
  preview.hidden = true;
  status.textContent = dirty() ? t('roles.draft') : '';
  notify();
  panel.querySelector('output')!.textContent = Object.keys(draft.rules).length + ' / ' + saved!.roles.length;
}

function draw() {
  if (!saved) return;
  changed();
  enabled.checked = draft.enabled;
  panel.querySelector('section')!.hidden = !draft.enabled;
  list.replaceChildren();
  const roles = new Map(saved.roles.map(role => [role.name, role]));
  const names = new Set([...roles.keys(), ...Object.keys(draft.rules)]);
  for (const name of names) {
    const role = roles.get(name);
    const description = role?.description ?? t('roles.missing');
    if (!(name + ' ' + description).toLowerCase().includes(search.value.toLowerCase())) continue;
    const row = document.createElement('article');
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = Object.hasOwn(draft.rules, name);
    label.append(check, ' ' + name + (role?.project ? ' · ' + t('roles.project') : ''));
    const info = document.createElement('small');
    info.textContent = description;
    row.append(label, info);
    check.onchange = () => {
      if (check.checked) draft.rules[name] = description;
      else delete draft.rules[name];
      draw();
    };
    if (check.checked && role) {
      const editor = document.createElement('textarea');
      editor.className = 'text-input';
      editor.maxLength = 4000;
      editor.setAttribute('aria-label', name + ' · ' + t('roles.criteria'));
      editor.value = draft.rules[name];
      editor.oninput = () => { draft.rules[name] = editor.value; changed(); };
      const reset = document.createElement('button');
      reset.textContent = t('settings.resetSection');
      reset.onclick = () => { editor.value = draft.rules[name] = description; changed(); };
      const title = document.createElement('small');
      title.textContent = t('roles.criteria');
      row.append(title, editor, reset);
    }
    list.append(row);
  }
}

function restore() {
  if (!saved) return;
  search.value = '';
  draft = structuredClone(saved.selection);
  draw();
  if (!saved.managed) status.textContent = t('roles.unmanaged');
}

async function request(action: RoleRequest['action']): Promise<boolean> {
  if (!target) return false;
  const token = ++sequence;
  reload.disabled = field.disabled = true;
  const result = await window.pet.roleSettings({ ...target, action, revision: saved?.revision, selection: action === 'read' ? undefined : draft }).catch(() => null);
  if (token !== sequence) return false;
  reload.disabled = false;
  field.disabled = !result && !saved;
  if (!result) {
    saveFailed = action === 'save';
    preview.hidden = true;
    status.setAttribute('role', 'alert');
    status.textContent = saveFailed ? t('roles.saveFailed') + ' ' + t('roles.error') : t('roles.error');
    status.scrollIntoView({ block: 'nearest' });
    return false;
  }
  if ('canceled' in result) {
    changed();
    return false;
  }
  if (action === 'preview') {
    preview.textContent = result.preview;
    preview.hidden = false;
    preview.scrollIntoView({ block: 'nearest' });
    return true;
  }
  saved = result;
  activeRoles.textContent = result.selection.enabled
    ? result.roles.filter(role => Object.hasOwn(result.selection.rules, role.name))
      .map(role => role.name).join(' · ')
    : '';
  restore();
  if (action === 'save') {
    status.textContent = t('roles.saved');
    status.scrollIntoView({ block: 'nearest' });
  }
  return true;
}

enabled.onchange = () => { draft.enabled = enabled.checked; draw(); };
search.oninput = draw;
panel.querySelector('fieldset')!.onclick = event => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  switch (event.target.id) {
    case 'roles-all':
      for (const role of saved!.roles) draft.rules[role.name] ??= role.description;
      draw();
      break;
    case 'roles-none': draft.rules = {}; draw(); break;
    case 'roles-cancel': restore(); break;
    case 'roles-save': {
      const pending = request('save').finally(() => {
        if (applying === pending) applying = undefined;
      });
      applying = pending;
      break;
    }
    case 'roles-preview': void request('preview'); break;
  }
};
reload.onclick = async () => {
  if (await confirmLeave()) await request('read');
};
panel.querySelector('summary')!.addEventListener('click', async event => {
  if (!panel.open || !dirty()) return;
  event.preventDefault();
  if (await confirmLeave()) panel.open = false;
});
export const rolePanel = {
  dirty,
  confirmLeave,
  onDraftChange(callback: () => void) { notify = callback; },
  expand() { panel.open = true; },
  bind(profile: PetProfile | null) {
    const workspace = profile?.workspacePath;
    panel.hidden = !workspace || (profile?.agent?.kind ?? 'codex') !== 'codex';
    if (!panel.hidden && target?.id === profile?.id && target?.workspace === workspace) return;
    sequence++;
    applying = undefined;
    saveFailed = false;
    target = !panel.hidden && profile && workspace ? { id: profile.id, workspace } : undefined;
    saved = undefined;
    activeRoles.textContent = '';
    notify();
    list.replaceChildren();
    enabled.checked = false;
    panel.querySelector('section')!.hidden = true;
    preview.textContent = '';
    status.textContent = '';
    preview.hidden = true;
    if (target) void request('read');
  },
};
