import type { PetProfile } from '../preload';
import type { RoleResult, RoleRequest, Selection } from '../shared/subagents';
import { t } from '../shared/i18n';

const panel = document.querySelector<HTMLDetailsElement>('#roles')!;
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

function changed() {
  preview.hidden = true;
  status.textContent = '';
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

async function request(action: RoleRequest['action']) {
  if (!target) return;
  const token = ++sequence;
  field.disabled = true;
  const result = await window.pet.roleSettings({ ...target, action, revision: saved?.revision, selection: action === 'read' ? undefined : draft }).catch(() => null);
  if (token !== sequence) return;
  field.disabled = !result && !saved;
  if (!result) { status.textContent = t('roles.error'); return; }
  if (action === 'preview') {
    preview.textContent = result.preview;
    preview.hidden = false;
    preview.scrollIntoView({ block: 'nearest' });
    return;
  }
  saved = result;
  restore();
  if (action === 'save') status.textContent = t('roles.saved');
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
    case 'roles-save': void request('save'); break;
    case 'roles-preview': void request('preview'); break;
  }
};
panel.querySelector<HTMLButtonElement>('#roles-reload')!.onclick = () => void request('read');
export const rolePanel = {
  expand() { panel.open = true; },
  bind(profile: PetProfile | null) {
    const workspace = profile?.workspacePath;
    panel.hidden = !workspace || (profile?.agent?.kind ?? 'codex') !== 'codex';
    if (!panel.hidden && target?.id === profile?.id && target?.workspace === workspace) return;
    sequence++;
    target = !panel.hidden && profile && workspace ? { id: profile.id, workspace } : undefined;
    saved = undefined;
    list.replaceChildren();
    enabled.checked = false;
    panel.querySelector('section')!.hidden = true;
    preview.textContent = '';
    status.textContent = '';
    preview.hidden = true;
    if (target) void request('read');
  },
};
