import { agentKindLabels, type AgentKind } from '../shared/agentEvents';
import './speechBubble.css';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { perf } from './perf';
import type { ChatImage, ChatTranscript, ScreenCaptureResult } from '../shared/chat';
import { workspaceFolderName } from '../shared/petGroups';
import { t } from '../shared/i18n';

// agent 回覆是 GFM markdown;breaks 讓單一換行也換行(聊天語感)
marked.setOptions({ gfm: true, breaks: true });

export interface SpeechBubble {
  element: HTMLElement;
  input: HTMLTextAreaElement;
  isVisible: () => boolean;
  containsPoint: (x: number, y: number) => boolean;
  setPetName: (name: string) => void;
  /** 顯示工作目錄最後一層名稱；完整路徑保留在 hover 提示。 */
  setWorkspacePath: (path?: string) => void;
  /** 定位並顯示;reveal=false 只定位不顯示(供收合狀態下把未讀狀態膠囊放到寵物旁)。 */
  showAt: (anchorX: number, anchorY: number, avoidRect?: SpeechBubbleAvoidRect, reveal?: boolean) => void;
  hide: () => void;
  destroy: () => void;
  /** 對話進行中(泡泡不因移開游標而隱藏;Enter 送出被擋)。 */
  isBusy: () => boolean;
  /** 使用者是否將泡泡切成常駐展開。 */
  isPinned: () => boolean;
  /** 寬度把手拖曳中(hover 邏輯須保持互動、不得收合或重新定位)。 */
  isResizing: () => boolean;
  /** 清空輸入框與待送附件(送出被 main 接受後由 renderer 呼叫;不綁在 beginTurn——佇列接續時會洗掉正在打的字)。 */
  clearComposer: () => void;
  /** 顯示 AI 最近一次讀取的截圖，不加入待送附件。 */
  setScreenPreview: (image: ChatImage | null) => void;
  resetProject: () => void;
  /** 排隊中的訊息清單(輸入框上方;每則 ✕ → onRemoveQueued);空陣列收合。 */
  setQueue: (list: { id: string; text: string; hasImages: boolean }[]) => void;
  /** 就地錯誤(workspace 未設定/佇列滿):回覆區紅字 + activity 提示,不動 busy 狀態。 */
  showError: (message: string) => void;
  /** turn 開始:清回覆區、顯示狀態列;text = 這一輪交辦的內容,會釘在回覆上方(省略則清空該列)。 */
  beginTurn: (text?: string) => void;
  /** 回覆文字增量(自動展開回覆區並捲到底)。 */
  appendText: (chunk: string) => void;
  /** 回填上次對話(重啟後);已有進行中或已顯示的內容時不覆蓋。 */
  restoreTranscript: (transcript: ChatTranscript) => void;
  /** 狀態列文字(思考中…/正在執行 ○○);null 清空。 */
  setStatus: (status: string | null) => void;
  /** turn 結束:解鎖輸入框;失敗時紅字顯示訊息。 */
  endTurn: (ok: boolean, errorMessage?: string) => void;
  /** 顯示審批請求(描述 + 允許/拒絕);使用者按鈕後觸發 onApproval 並收合。 */
  showApproval: (requestId: string, description: string) => void;
  /** 審批已由別的 UI(中控面板)回覆:只收合審批區,不動 busy;requestId 不符或已收合則無事。 */
  hideApproval: (requestId: string) => void;
  /** 換語言:逐元素重套靜態標籤(不重建,不丟串流內容);暫態狀態文字留待下一事件自然更新。 */
  applyLocale: () => void;
  /** 顯示目前的模型/力度徽章(如「Codex · gpt-5.6-sol · low」);null 隱藏。 */
  setAgentInfo: (text: string | null) => void;
  /** 徽章列改成可點的控制項:模型 / 推理力度 / 運行模式。null 退回唯讀徽章。 */
  setAgentControls: (info: AgentControlsInfo | null) => void;
  /** 參考檔案清單(拖放到寵物身上的絕對路徑;泡泡最下方);空陣列隱藏區塊。 */
  setRefFiles: (list: { path: string; isDir: boolean }[]) => void;
}

export interface SpeechBubbleAvoidRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

type BubblePlacement = 'above' | 'below' | 'left' | 'right';

/** 泡泡徽章列的可調項目;models 供模型與力度的選單取值。 */
export interface AgentControlsInfo {
  kind: AgentKind;
  /** 目前選中的模型 id('' = 該 CLI 預設)。 */
  model: string;
  /** 目前推理力度('' = 預設)。 */
  effort: string;
  /** 運行模式(權限)。 */
  permission: 'readonly' | 'plan' | 'ask' | 'auto';
  models: { id: string; label: string; efforts: string[]; isDefault?: boolean; defaultEffort?: string }[];
}

interface SpeechBubbleOptions {
  petId?: string;
  petName?: string;
  workspacePath?: string;
  /** Electron 疊層預設不可聚焦；按輸入框時由主程序暫時開放鍵盤焦點。 */
  requestInputFocus?: () => Promise<void>;
  releaseInputFocus?: () => void;
  /** 由目前對話往前讀取一輪，不更動輸入框。 */
  onReadTurn?: (offset: number) => Promise<ChatTranscript | null>;
  /** 送出文字或圖片，忙碌時由主程序排隊。 */
  onSend?: (text: string, images: ChatImage[]) => void;
  /** 使用者點擊截圖才擷取；先附在輸入框，按 Enter 後才送出。 */
  onCaptureScreen?: () => Promise<ScreenCaptureResult>;
  /** 停止鈕/Esc 中斷進行中的 turn。 */
  onCancel?: () => void;
  /** 審批按鈕(允許/拒絕)的回覆。 */
  onApproval?: (requestId: string, allow: boolean, feedback?: string) => void;
  /** 回覆區的連結點擊(交給外部瀏覽器開)。 */
  onOpenLink?: (url: string) => void;
  /** 「新對話」鈕:清掉 session,下一句從零開始。 */
  onNewSession?: () => void;
  /** 徽章列的 📁:開資料夾對話框改這隻寵的工作目錄。 */
  onChooseWorkspace?: () => void;
  /** 徽章列的 📎:以系統對話框加入參考檔案或資料夾。 */
  onChooseRefFiles?: () => void;
  /** 參考檔案清單的 ✕(移除該路徑)。 */
  onRemoveRef?: (path: string) => void;
  /** 佇列清單的 ✕(移除該則排隊訊息)。 */
  onRemoveQueued?: (taskId: string) => void;
  /** 徽章列改了模型/力度/運行模式(只帶變更的那項)。 */
  onAgentChange?: (patch: { kind?: AgentKind; model?: string; effort?: string; permission?: string }) => void;
}

const VIEWPORT_MARGIN = 12;
const ANCHOR_GAP = 16;
const MAX_PASTED_IMAGES = 4;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set<ChatImage['mimeType']>([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export function createSpeechBubble(options: SpeechBubbleOptions = {}): SpeechBubble {
  const element = document.createElement('aside');
  element.className = 'pet-speech-bubble';
  element.setAttribute('role', 'group');
  element.setAttribute('aria-label', t('bubble.aria'));
  element.setAttribute('aria-hidden', 'true');

  let currentPetName = options.petName ?? '';
  const labelText = (): string => t('bubble.promptLabel', { name: currentPetName || t('common.petFallback') });
  const label = document.createElement('label');
  label.textContent = labelText();

  // 工作目錄:徽章列的第一顆 chip(chip 是下面的 function 宣告,已提升)。
  // 點了就開資料夾對話框改這隻寵的 cwd;沒設定時也照樣顯示,那是最短的補救入口
  // (沒 workspacePath 送訊息本來就會被擋)。
  let currentWorkspacePath: string | undefined;
  const workspace = chip('', '', () => options.onChooseWorkspace?.());
  workspace.classList.add('bubble-workspace');
  const setWorkspacePath = (path?: string): void => {
    currentWorkspacePath = path;
    const name = workspaceFolderName(path);
    workspace.textContent = `📁 ${name || t('bubble.workspaceEmpty')}`;
    workspace.title = path || t('bubble.pickWorkspace');
  };
  setWorkspacePath(options.workspacePath);

  // 外側上、下角控制：實際靠左或靠右由 showAt 依螢幕中心動態決定。
  const pinHotspot = document.createElement('div');
  pinHotspot.className = 'bubble-pin-hotspot';
  const pin = document.createElement('button');
  pin.type = 'button';
  pin.className = 'bubble-corner-dot bubble-pin';
  pin.setAttribute('aria-pressed', 'false'); // aria/title 由 applyStaticTexts 統一套(i18n)
  pin.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.2 2.2h5.6l-1 3.4 2.1 2.1v1.1H8.7V14L8 15l-.7-1V8.8H4.1V7.7l2.1-2.1-1-3.4Z"/></svg>';
  pinHotspot.append(pin);
  const activity = document.createElement('div');
  activity.className = 'bubble-activity idle read';
  activity.setAttribute('role', 'status');
  const activityDot = document.createElement('span');
  activityDot.className = 'bubble-activity-dot';
  const activityText = document.createElement('span');
  activityText.className = 'bubble-activity-text';
  activity.append(activityDot, activityText);
  activity.setAttribute('aria-label', t('bubble.activityAria', { text: t('bubble.actIdle') }));
  activity.title = t('bubble.actIdle');
  let pinned = false;
  const setPinLabels = (): void => {
    pin.setAttribute('aria-label', pinned ? t('bubble.pinAriaOn') : t('bubble.pinAriaOff'));
    pin.title = pinned ? t('bubble.pinTitleOn') : t('bubble.pinTitleOff');
  };
  let activityReadTimer: ReturnType<typeof setTimeout> | null = null;
  let lastActivityKey = 'idle:閒置';
  const markActivityRead = (): void => {
    if (activityReadTimer) clearTimeout(activityReadTimer);
    activityReadTimer = null;
    activity.classList.add('read');
  };
  const setActivity = (state: 'idle' | 'working' | 'approval' | 'done' | 'error', text: string): void => {
    const key = `${state}:${text}`;
    activity.classList.remove('idle', 'working', 'approval', 'done', 'error');
    activity.classList.add(state);
    activityText.textContent = text;
    activity.setAttribute('aria-label', t('bubble.activityAria', { text }));
    activity.title = text;
    if (key !== lastActivityKey) {
      lastActivityKey = key;
      if (activityReadTimer) clearTimeout(activityReadTimer);
      activityReadTimer = null;
      activity.classList.remove('read');
    }
  };
  activity.addEventListener('pointerenter', () => {
    if (activity.classList.contains('read')) return;
    activityReadTimer = setTimeout(markActivityRead, 500);
  });
  activity.addEventListener('pointerleave', () => {
    if (!activityReadTimer) return;
    clearTimeout(activityReadTimer);
    activityReadTimer = null;
  });
  // 點泡泡 = 已讀:動手碰泡泡(讀回覆、打字、按鈕)代表狀態已經看到了,
  // 膠囊不該還停在未讀。用 pointerdown 而非 click,拖曳寬度把手那類不放開的操作也算。
  element.addEventListener('pointerdown', markActivityRead);
  pin.addEventListener('click', () => {
    pinned = !pinned;
    pin.classList.toggle('active', pinned);
    pin.setAttribute('aria-pressed', String(pinned));
    setPinLabels();
  });

  // textarea 才能承載多行(Shift+Enter 換行);高度隨內容自動增長,上限由 CSS max-height 管
  const input = document.createElement('textarea');
  input.rows = 1;
  input.placeholder = t('bubble.inputPlaceholder');
  input.maxLength = 1000;
  input.autocomplete = 'off';
  const inputId = `pet-speech-input-${options.petId ?? 'default'}`;
  label.htmlFor = inputId;
  input.id = inputId;
  const autosize = (): void => {
    input.style.height = 'auto';
    // scrollHeight 不含上下邊框，補回差額避免單行文字也出現捲軸。
    const borders = input.offsetHeight - input.clientHeight;
    input.style.height = `${input.scrollHeight + borders}px`;
  };
  input.addEventListener('input', autosize);

  /* 送出過的訊息歷史(↑/↓ 叫回,像 shell)。只留在這顆泡泡的記憶體裡,不落盤;
   * 重啟後由 restoreTranscript 的最後一則使用者訊息 seed 一筆。 */
  const HISTORY_MAX = 50;
  const history: string[] = [];
  let historyIndex: number | null = null; // null = 沒在翻歷史
  const pushHistory = (text: string): void => {
    const value = text.trim();
    if (!value || history[history.length - 1] === value) return; // 連續重複的不重複收
    history.push(value);
    if (history.length > HISTORY_MAX) history.shift();
  };
  /** 帶入某一筆歷史;index 為 null 表示回到空白的 composer。 */
  const applyHistory = (index: number | null): void => {
    historyIndex = index;
    input.value = index === null ? '' : (history[index] ?? '');
    input.setSelectionRange(input.value.length, input.value.length); // 游標擺結尾,接著打就是續寫
    autosize();
  };

  // 回覆區 + 狀態列(含停止鈕):agent 對話的顯示面;泡泡是笨元件,事件對映由 main.ts 做。
  const reply = document.createElement('div');
  reply.className = 'bubble-reply';
  const mdBox = document.createElement('div');
  mdBox.className = 'reply-md';
  reply.append(mdBox);
  let replyRaw = '';
  const renderReply = (): void => {
    perf.renderReplies++;
    // agent 輸出是不可信文字:markdown 轉 HTML 後必經 DOMPurify 消毒
    mdBox.innerHTML = DOMPurify.sanitize(marked.parse(replyRaw) as string);
    reply.scrollTop = reply.scrollHeight;
  };
  /** 串流重渲以 rAF 批次:一幀內到達的多個 chunk 只重渲一次(全文重跑 marked 是 O(n),不能每 token 一次)。 */
  let renderQueued = false;
  const queueRenderReply = (): void => {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      renderReply();
    });
  };
  /* 交辦內容:把這一輪送出的那句釘在回覆上方(最多兩行,完整內容放 title)。
   * 多隻寵物同時在跑時,光看回覆認不出哪句交辦給了誰——這一行就是答案。 */
  const task = document.createElement('div');
  task.className = 'bubble-task';
  const taskLabel = document.createElement('span');
  taskLabel.className = 'bubble-task-label';
  const taskText = document.createElement('span');
  task.append(taskLabel, taskText);
  let currentTask: { text: string; labelKey: 'bubble.taskLabel' | 'bubble.lastChatYou' } | null = null;
  const setTask = (
    text: string | null,
    labelKey: 'bubble.taskLabel' | 'bubble.lastChatYou' = 'bubble.taskLabel',
  ): void => {
    currentTask = text ? { text, labelKey } : null;
    task.classList.toggle('open', !!text);
    taskLabel.textContent = text ? t(labelKey) : '';
    taskText.textContent = text ?? '';
    task.title = text ?? '';
  };

  /** containsPoint 的 rect 快取(100ms):見 containsPoint 內註解。 */
  let cachedRect: DOMRect | null = null;
  let cachedRectAt = 0;
  /** 收合後殘留狀態膠囊的 rect 快取(同 100ms 節奏)。 */
  let cachedActivityRect: DOMRect | null = null;
  let cachedActivityRectAt = 0;
  /** 回覆全文上限:超過就截頭保尾(切在段落邊界;截掉奇數個 ``` 圍欄要補回,防剩餘內文全被當 code block)。 */
  const MAX_REPLY_CHARS = 60_000;
  const truncateReplyRaw = (): void => {
    let start = replyRaw.length - MAX_REPLY_CHARS;
    const paragraph = replyRaw.indexOf('\n\n', start);
    if (paragraph >= 0 && paragraph < start + MAX_REPLY_CHARS / 2) start = paragraph + 2;
    const removed = replyRaw.slice(0, start);
    const fences = (removed.match(/^```/gm) ?? []).length;
    replyRaw = '…(前段過長已截斷)\n\n' + (fences % 2 === 1 ? '```\n' : '') + replyRaw.slice(start);
  };
  // 歷史與即時串流使用不同的 DOM，翻閱時保留草稿、附件與即時回覆。
  const past = document.createElement('div');
  past.className = 'bubble-reply bubble-past';
  const pastLabel = document.createElement('div');
  pastLabel.className = 'bubble-task-label';
  pastLabel.setAttribute('role', 'status');
  const pastUser = document.createElement('div');
  pastUser.style.whiteSpace = 'pre-wrap';
  const pastReply = document.createElement('div');
  pastReply.className = 'reply-md';
  past.append(pastLabel, pastUser, pastReply);
  let offset = 0;
  let request = 0;
  let loadingTurn = false;
  function exitHistory(): void {
    request++;
    loadingTurn = false;
    offset = 0;
    element.classList.remove('reading-history');
    past.classList.remove('open');
    pastLabel.textContent = pastUser.textContent = pastReply.textContent = '';
  }
  async function browseTurn(next: number): Promise<void> {
    if (next <= 0) { exitHistory(); return; }
    if (loadingTurn || !options.onReadTurn) return;
    const token = ++request;
    loadingTurn = true;
    try {
      const turn = await options.onReadTurn(next);
      if (token !== request) return;
      past.classList.add('open');
      if (!turn) {
        pastLabel.textContent = [t('bubble.noOlderTurn'), offset ? t('bubble.historyTurn', { n: offset }) : ''].join(' ');
        past.scrollTop = 0;
        return;
      }
      offset = next;
      element.classList.add('reading-history');
      pastLabel.textContent = t('bubble.historyTurn', { n: offset });
      pastUser.textContent = turn.user;
      pastReply.innerHTML = DOMPurify.sanitize(marked.parse(turn.reply) as string);
      past.scrollTop = 0;
    } catch {
      if (token !== request) return;
      past.classList.add('open');
      pastLabel.textContent = t('bubble.historyFailed');
    } finally {
      if (token === request) loadingTurn = false;
    }
  }
  for (const panel of [reply, past]) panel.addEventListener('click', (event) => {
    const anchor = (event.target as HTMLElement | null)?.closest?.('a');
    if (anchor?.href) {
      event.preventDefault();
      options.onOpenLink?.(anchor.href);
    }
  });

  // 模型/力度徽章(標題右下的小字)
  // 徽章列:靠左排「工作目錄 · 家別 · 模型 · 力度 · 運行模式」,「新對話」鈕留在最右
  const agentInfo = document.createElement('div');
  // 恆開:工作目錄 chip 住在這一列,沒有 agent 資訊時也要看得到、點得到
  agentInfo.className = 'bubble-agent-info open';
  const agentInfoText = document.createElement('span');
  // 可點的控制項(模型 / 力度 / 運行模式);沒有 setAgentControls 時保持隱藏,徽章維持唯讀文字
  const agentControls = document.createElement('span');
  agentControls.className = 'bubble-agent-controls';
  const newSessionBtn = document.createElement('button');
  newSessionBtn.type = 'button';
  newSessionBtn.className = 'bubble-new-session';
  newSessionBtn.textContent = t('bubble.newSession');
  newSessionBtn.title = t('bubble.newSessionTitle');
  const addRefsBtn = document.createElement('button');
  addRefsBtn.type = 'button';
  addRefsBtn.className = 'bubble-new-session';
  addRefsBtn.textContent = '📎';
  addRefsBtn.title = t('bubble.addRefsTitle');
  const captureBtn = document.createElement('button');
  captureBtn.type = 'button';
  captureBtn.className = 'bubble-new-session bubble-capture';
  captureBtn.hidden = !options.onCaptureScreen;
  // 工作目錄 chip 掛在 agentInfo 直接子層,不進 agentControls——
  // renderAgentControls() 會 replaceChildren() 清空 controls,兩條更新路徑分開才不會互相洗掉
  agentInfo.append(workspace, agentInfoText, agentControls, addRefsBtn, captureBtn, newSessionBtn);
  // 審批區塊:agent 想做危險操作時顯示,等使用者點頭
  const approvalBox = document.createElement('div');
  approvalBox.className = 'bubble-approval';
  const approvalText = document.createElement('div');
  approvalText.className = 'approval-text';
  const approvalFeedback = document.createElement('textarea');
  approvalFeedback.className = 'approval-feedback';
  approvalFeedback.rows = 2;
  approvalFeedback.maxLength = 1000;
  approvalFeedback.placeholder = t('bubble.approvalFeedbackPlaceholder');
  const approvalButtons = document.createElement('div');
  approvalButtons.className = 'approval-buttons';
  const allowButton = document.createElement('button');
  allowButton.type = 'button';
  allowButton.className = 'approval-allow';
  allowButton.textContent = t('common.allow');
  const denyButton = document.createElement('button');
  denyButton.type = 'button';
  denyButton.className = 'approval-deny';
  denyButton.textContent = t('common.deny');
  approvalButtons.append(allowButton, denyButton);
  approvalBox.append(approvalText, approvalFeedback, approvalButtons);
  let approvalRequestId: string | null = null;
  const answerApproval = (allow: boolean): void => {
    if (!approvalRequestId) return;
    const requestId = approvalRequestId;
    const feedback = approvalFeedback.value.trim();
    approvalRequestId = null;
    // textarea 聚焦時 overlay 會暫時攔截鍵盤；收起選擇框前必須主動 blur，
    // 否則隱藏的欄位仍可能讓透明桌面層卡在輸入模式。
    approvalFeedback.blur();
    approvalBox.classList.remove('open');
    approvalFeedback.value = '';
    setActivity('working', allow ? t('bubble.actAllowed') : t('bubble.actDenied'));
    options.onApproval?.(requestId, allow, allow ? undefined : feedback);
  };
  allowButton.addEventListener('click', () => answerApproval(true));
  denyButton.addEventListener('click', () => answerApproval(false));
  approvalFeedback.addEventListener('pointerdown', (event) => {
    if (!options.requestInputFocus || document.activeElement === approvalFeedback) return;
    event.preventDefault();
    void options.requestInputFocus().then(() => approvalFeedback.focus());
  });
  approvalFeedback.addEventListener('blur', () => options.releaseInputFocus?.());

  // 新對話:turn 進行中不給按(要先停止);按下後就地清空回覆區,視覺上等於「重新開始」
  newSessionBtn.addEventListener('click', () => {
    if (busy) return;
    exitHistory();
    setTask(null);
    setScreenPreview(null);
    replyRaw = '';
    reply.replaceChildren(mdBox);
    mdBox.innerHTML = '';
    reply.classList.remove('open');
    newSessionBtn.textContent = t('bubble.newSessionDone');
    setTimeout(() => (newSessionBtn.textContent = t('bubble.newSession')), 1400);
    options.onNewSession?.();
  });
  addRefsBtn.addEventListener('click', () => options.onChooseRefFiles?.());

  // 參考檔案清單(泡泡最下方):拖放檔案/資料夾到寵物身上後出現,每列可 ✕ 移除
  const refsBox = document.createElement('div');
  refsBox.className = 'bubble-refs';

  const screenPreviewBox = document.createElement('div');
  screenPreviewBox.className = 'bubble-images bubble-screen-preview';
  const screenPreviewLabel = document.createElement('span');
  const screenPreviewImages = document.createElement('div');
  screenPreviewImages.className = 'bubble-image-previews';
  screenPreviewBox.append(screenPreviewLabel, screenPreviewImages);
  const makeImagePreview = (image: ChatImage): HTMLImageElement => {
    const preview = document.createElement('img');
    preview.src = `data:${image.mimeType};base64,${image.data}`;
    preview.alt = image.name || t('bubble.imagePreview');
    return preview;
  };
  const setScreenPreview = (image: ChatImage | null): void => {
    screenPreviewImages.replaceChildren(...(image ? [makeImagePreview(image)] : []));
    screenPreviewBox.classList.toggle('open', !!image);
  };

  // 截圖與貼上的圖片先預覽；送出被接受後才清空。
  const imagesBox = document.createElement('div');
  imagesBox.className = 'bubble-images';
  const imagePreviews = document.createElement('div');
  imagePreviews.className = 'bubble-image-previews';
  const imagesText = document.createElement('span');
  const clearImages = document.createElement('button');
  clearImages.type = 'button';
  clearImages.textContent = t('bubble.removeImages');
  clearImages.title = t('bubble.removeImagesTitle');
  imagesBox.append(imagesText, clearImages, imagePreviews);
  let pendingImages: ChatImage[] = [];
  let composerRevision = 0;
  let capturing = false;
  const captureStatus = document.createElement('div');
  captureStatus.className = 'bubble-capture-status';
  captureStatus.setAttribute('role', 'status');
  const updateCaptureButton = (): void => {
    captureBtn.textContent = t(capturing ? 'bubble.capturing' : 'bubble.captureScreen');
    captureBtn.title = t('bubble.captureScreenTitle');
    captureBtn.disabled = capturing || pendingImages.length >= MAX_PASTED_IMAGES;
  };
  const updateImagesBox = (): void => {
    imagesText.textContent = t('bubble.imagesPasted', { n: pendingImages.length });
    imagesBox.classList.toggle('open', pendingImages.length > 0);
    imagePreviews.replaceChildren(...pendingImages.map(makeImagePreview));
    updateCaptureButton();
  };
  clearImages.addEventListener('click', () => {
    composerRevision++;
    pendingImages = [];
    captureStatus.textContent = '';
    updateImagesBox();
  });
  captureBtn.addEventListener('click', async () => {
    if (!options.onCaptureScreen || capturing || pendingImages.length >= MAX_PASTED_IMAGES) return;
    const revision = composerRevision;
    capturing = true;
    captureStatus.textContent = '';
    updateCaptureButton();
    try {
      const result = await options.onCaptureScreen();
      if (revision !== composerRevision) return;
      if (!result.ok) { captureStatus.textContent = result.reason; return; }
      if (pendingImages.length >= MAX_PASTED_IMAGES) { captureStatus.textContent = t('bubble.imageLimit'); return; }
      pendingImages.push(result.image);
      if (!input.value.trim()) { input.value = t('bubble.screenPrompt'); autosize(); }
      updateImagesBox();
      await options.requestInputFocus?.();
      if (revision === composerRevision && element.classList.contains('visible')) input.focus();
      else options.releaseInputFocus?.();
    } catch {
      if (revision === composerRevision) captureStatus.textContent = t('screen.failed');
    } finally {
      capturing = false;
      updateCaptureButton();
    }
  });

  const statusRow = document.createElement('div');
  statusRow.className = 'bubble-status-row';
  const status = document.createElement('div');
  status.className = 'bubble-status';
  const stop = document.createElement('button');
  stop.className = 'bubble-stop';
  stop.type = 'button';
  stop.textContent = t('bubble.stop');
  statusRow.append(status, stop);

  // 佇列清單(輸入框上方):turn 進行中再送出的訊息排在這裡,每則可 ✕ 移除
  const queueBox = document.createElement('div');
  queueBox.className = 'bubble-queue';

  element.append(pinHotspot, activity, label, agentInfo, task, reply, past, approvalBox, statusRow, captureStatus, screenPreviewBox, imagesBox, queueBox, input, refsBox);

  // 手動尺寸只保留在這顆泡泡，雙擊把手分別還原寬度或高度。
  let resizing = false;
  let finishResize: (() => void) | undefined;
  const visibleReply = () => past.offsetHeight ? past : reply;
  function resizeContent(total: number): void {
    const output = visibleReply();
    let replyHeight = output.offsetHeight;
    let inputHeight = input.offsetHeight;
    const delta = total - replyHeight - inputHeight;
    if (!replyHeight) {
      inputHeight = Math.max(42, total);
    } else if (delta > 0) {
      // 每次移動都重新量測，讓換行、串流回覆及歷史訊息的實際高度決定分配。
      const forReply = Math.min(delta, Math.max(0, output.scrollHeight - output.clientHeight));
      const forInput = Math.min(delta - forReply, Math.max(0, input.scrollHeight - input.clientHeight));
      const shared = delta - forReply - forInput;
      // 以總高度的奇偶分配餘數，慢速逐像素拖動時兩區也能輪流增長。
      replyHeight += forReply + Math.ceil(total / 2) - Math.ceil((total - shared) / 2);
      inputHeight = total - replyHeight;
    } else {
      replyHeight = Math.max(40, replyHeight + delta);
      inputHeight = Math.max(42, total - replyHeight);
    }
    element.style.setProperty('--composer-height', `${inputHeight}px`);
    if (replyHeight) element.style.setProperty('--reply-height', `${replyHeight}px`);
  }
  const makeResizeHandle = (side: 'left' | 'right' | 'top' | 'bottom'): HTMLDivElement => {
    const vertical = side === 'top' || side === 'bottom';
    const handle = document.createElement('div');
    handle.className = `bubble-resize ${side}`;
    handle.title = t('bubble.resizeTitle');
    handle.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || resizing) return;
      event.preventDefault();
      const startRect = element.getBoundingClientRect();
      resizing = true;
      // 先把目前寬度固定成 inline width、再清掉上次的手動 max-width——
      // max-width 永遠壓過 width,不清的話調窄後就再也拉不寬。
      const startReply = visibleReply().offsetHeight;
      const startInput = input.offsetHeight;
      if (!vertical) {
        element.style.width = `${Math.round(startRect.width)}px`;
        element.style.maxWidth = '';
      }
      // move/up 掛 window,不用 setPointerCapture:實測疊層視窗(type: panel、不可聚焦)的
      // pointer capture 會靜默失敗(hasPointerCapture 為 false),游標一離開把手事件就斷。
      const onMove = (move: PointerEvent): void => {
        if (move.pointerId !== event.pointerId) return;
        if (vertical) {
          const dy = (move.clientY - event.clientY) * (side === 'top' ? -1 : 1);
          const room = window.innerHeight - 2 * VIEWPORT_MARGIN - startRect.height;
          resizeContent(Math.round(startReply + startInput + Math.min(dy, room)));
          const top = side === 'top' ? startRect.bottom - element.offsetHeight : startRect.top;
          element.style.top = `${Math.max(VIEWPORT_MARGIN, Math.min(top, window.innerHeight - VIEWPORT_MARGIN - element.offsetHeight))}px`;
          return;
        }
        // 拖曳中固定對側邊緣、寬度直接跟著游標（CSS min/max-width 會夾限）；收手後才交還 showAt 重新定位。
        const width = side === 'right'
          ? move.clientX - startRect.left
          : startRect.right - move.clientX;
        element.style.width = `${Math.round(width)}px`;
        if (side === 'left') element.style.left = `${Math.round(startRect.right - element.offsetWidth)}px`;
      };
      const onUp = (): void => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        window.removeEventListener('blur', onUp);
        resizing = false;
        finishResize = undefined;
        if (vertical) {
          showAt(lastAnchorX, lastAnchorY, lastAvoidRect);
          return;
        }
        // 夾限後的實際寬度轉成上限；包進 min() 讓密度上限(半屏/三分之一屏)仍然有效。
        element.style.maxWidth = `min(${element.offsetWidth}px, var(--bubble-max-width, calc(50vw - 24px)))`;
        element.style.width = '';
        showAt(lastAnchorX, lastAnchorY, lastAvoidRect);
      };
      finishResize = onUp;
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      window.addEventListener('blur', onUp);
    });
    handle.addEventListener('dblclick', () => {
      if (vertical) {
        element.style.removeProperty('--composer-height');
        element.style.removeProperty('--reply-height');
        autosize();
      } else element.style.maxWidth = '';
      showAt(lastAnchorX, lastAnchorY, lastAvoidRect);
    });
    return handle;
  };
  element.append(makeResizeHandle('left'), makeResizeHandle('right'), makeResizeHandle('top'), makeResizeHandle('bottom'));
  document.body.appendChild(element);

  let busy = false;

  input.addEventListener('pointerdown', (event) => {
    if (!options.requestInputFocus || document.activeElement === input) return;
    // 先讓 Electron 視窗可聚焦，再由 renderer 聚焦輸入框；否則只會看得到游標，收不到鍵盤。
    event.preventDefault();
    void options.requestInputFocus().then(() => {
      if (element.classList.contains('visible')) input.focus();
      else options.releaseInputFocus?.();
    });
  });
  input.addEventListener('blur', () => options.releaseInputFocus?.());
  input.addEventListener('paste', (event) => {
    const files = [...(event.clipboardData?.files ?? [])].filter((file) => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    const text = event.clipboardData?.getData('text/plain');
    if (text) {
      const start = input.selectionStart;
      const end = input.selectionEnd;
      input.setRangeText(text, start, end, 'end');
      autosize();
    }
    const slots = Math.max(0, MAX_PASTED_IMAGES - pendingImages.length);
    const revision = composerRevision;
    for (const file of files.slice(0, slots)) {
      if (!ACCEPTED_IMAGE_TYPES.has(file.type as ChatImage['mimeType']) || file.size > MAX_IMAGE_BYTES) continue;
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        if (revision !== composerRevision || typeof reader.result !== 'string' || pendingImages.length >= MAX_PASTED_IMAGES) return;
        const comma = reader.result.indexOf(',');
        if (comma < 0) return;
        pendingImages.push({
          mimeType: file.type as ChatImage['mimeType'],
          data: reader.result.slice(comma + 1),
          name: file.name || undefined,
        });
        updateImagesBox();
      });
      reader.readAsDataURL(file);
    }
  });
  input.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    const reading = loadingTurn || past.classList.contains('open');
    if (reading && event.key === 'Escape') {
      event.preventDefault();
      exitHistory();
      return;
    }
    if (event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      if (event.ctrlKey || event.metaKey || event.altKey || !options.onReadTurn || approvalRequestId) return;
      if (event.key === 'ArrowDown' && !reading) return;
      event.preventDefault();
      void browseTurn(offset + (event.key === 'ArrowUp' ? 1 : -1));
      return;
    }
    if (event.key === 'Enter') {
      // Shift+Enter = 換行(交給 textarea 預設行為);IME 選字的 Enter(注音/日文)不可觸發送出
      if (event.shiftKey) return;
      event.preventDefault();
      // busy 中也可送出:main 端會排入佇列(是否清空輸入框由 invoke 回覆決定)
      if (capturing) return;
      if (input.value.trim() || pendingImages.length) {
        options.onSend?.(input.value.trim(), [...pendingImages]);
      }
      return;
    }
    // Esc 只收鍵盤焦點;中斷執行以停止鈕為主
    if (event.key === 'Escape') input.blur();
    /* ↑/↓ 叫回送出過的訊息:空白時按 ↑ 進歷史;進去之後只要內容沒被改過就繼續翻,
     * 一改就自動退出,方向鍵回到 textarea 原本的游標移動(才不會卡到多行編輯)。
     * IME 選字中(注音/日文)的方向鍵是選字用的,絕對不可攔。 */
    if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && !event.isComposing) {
      const browsing = historyIndex !== null && input.value === history[historyIndex];
      if (event.key === 'ArrowUp') {
        if (browsing) {
          if (historyIndex! > 0) { event.preventDefault(); applyHistory(historyIndex! - 1); }
          else event.preventDefault(); // 已經是最舊的一筆,停住不動
        } else if (input.value === '' && history.length) {
          event.preventDefault();
          applyHistory(history.length - 1);
        }
        return;
      }
      if (browsing) {
        event.preventDefault();
        // 翻回最新一筆之後再按 ↓ = 回到空白的 composer
        applyHistory(historyIndex! < history.length - 1 ? historyIndex! + 1 : null);
      }
    }
  });
  stop.addEventListener('click', () => options.onCancel?.());

  let lastAnchorX = 0;
  let lastAnchorY = 0;
  let lastAvoidRect: SpeechBubbleAvoidRect | undefined;

  function showAt(anchorX: number, anchorY: number, avoidRect?: SpeechBubbleAvoidRect, reveal = true): void {
    lastAnchorX = anchorX;
    lastAnchorY = anchorY;
    lastAvoidRect = avoidRect;
    if (!resizing && element.style.getPropertyValue('--composer-height')) {
      const excess = element.offsetHeight + 2 * VIEWPORT_MARGIN - window.innerHeight;
      if (excess > 0) {
        resizeContent(visibleReply().offsetHeight + input.offsetHeight - excess);
      }
    }
    const width = element.offsetWidth;
    const height = element.offsetHeight;
    const avoided = avoidRect ?? {
      left: anchorX,
      right: anchorX,
      top: anchorY,
      bottom: anchorY,
    };
    const available = {
      above: avoided.top - VIEWPORT_MARGIN,
      below: window.innerHeight - VIEWPORT_MARGIN - avoided.bottom,
      left: avoided.left - VIEWPORT_MARGIN,
      right: window.innerWidth - VIEWPORT_MARGIN - avoided.right,
    };
    const horizontalNeed = width + ANCHOR_GAP;
    const verticalNeed = height + ANCHOR_GAP;
    const sideOrder: BubblePlacement[] = available.left >= available.right
      ? ['left', 'right']
      : ['right', 'left'];
    let placement: BubblePlacement;
    if (available.above >= verticalNeed) {
      placement = 'above';
    } else if (available[sideOrder[0] as 'left' | 'right'] >= horizontalNeed) {
      placement = sideOrder[0];
    } else if (available[sideOrder[1] as 'left' | 'right'] >= horizontalNeed) {
      placement = sideOrder[1];
    } else if (available.below >= verticalNeed) {
      placement = 'below';
    } else {
      // 角色或泡泡極大時可能沒有完整空位；選相對容納比例最高的方向。
      placement = (Object.entries({
        above: available.above / verticalNeed,
        below: available.below / verticalNeed,
        left: available.left / horizontalNeed,
        right: available.right / horizontalNeed,
      }) as Array<[BubblePlacement, number]>).sort((a, b) => b[1] - a[1])[0][0];
    }

    let left = anchorX - width / 2;
    let top = avoided.top - height - ANCHOR_GAP;
    if (placement === 'below') top = avoided.bottom + ANCHOR_GAP;
    if (placement === 'left') {
      left = avoided.left - width - ANCHOR_GAP;
      top = anchorY - height / 2;
    } else if (placement === 'right') {
      left = avoided.right + ANCHOR_GAP;
      top = anchorY - height / 2;
    }
    left = Math.max(VIEWPORT_MARGIN, Math.min(window.innerWidth - width - VIEWPORT_MARGIN, left));
    top = Math.max(VIEWPORT_MARGIN, Math.min(window.innerHeight - height - VIEWPORT_MARGIN, top));

    const tailLeft = Math.max(22, Math.min(width - 22, anchorX - left));
    const tailTop = Math.max(22, Math.min(height - 22, anchorY - top));
    element.style.left = `${Math.round(left)}px`;
    element.style.top = `${Math.round(top)}px`;
    element.style.setProperty('--tail-left', `${Math.round(tailLeft)}px`);
    element.style.setProperty('--tail-top', `${Math.round(tailTop)}px`);
    element.classList.remove('below', 'left-of', 'right-of');
    if (placement === 'below') element.classList.add('below');
    if (placement === 'left') element.classList.add('left-of');
    if (placement === 'right') element.classList.add('right-of');
    element.classList.toggle('outer-left', left + width / 2 < window.innerWidth / 2);
    element.classList.toggle('outer-right', left + width / 2 >= window.innerWidth / 2);
    element.classList.add('placed'); // 定位過:收合後未讀狀態膠囊才有正確位置可駐留
    if (reveal) {
      element.classList.add('visible');
      element.setAttribute('aria-hidden', 'false');
    }
    cachedRect = null; // 位置剛變,舊 rect 作廢
    cachedActivityRect = null;
  }

  // 寬度改為隨內容伸縮（max-content + 上限）：串流回覆會讓尺寸中途變化，
  // 用上次錨點重新定位，避免泡泡長出螢幕邊緣。showAt 只動 left/top，不會造成觀察迴圈。
  const resizeObserver = new ResizeObserver(() => {
    if (resizing) return; // 拖曳中位置由把手直接控制,收手時會補一次 showAt
    if (element.classList.contains('visible')) showAt(lastAnchorX, lastAnchorY, lastAvoidRect);
  });
  resizeObserver.observe(element);

  function hide(): void {
    exitHistory();
    if (document.activeElement === input) input.blur();
    element.classList.remove('visible');
    element.setAttribute('aria-hidden', 'true');
    cachedRect = null;
  }

  /** 靜態標籤集中重套(i18n):create 收尾呼叫一次,applyLocale 換語言時再呼叫。
   *  暫態文字(思考中…/膠囊當下狀態)不在此列,留待下一個事件自然更新。 */
  const applyStaticTexts = (): void => {
    element.setAttribute('aria-label', t('bubble.aria'));
    label.textContent = labelText();
    setPinLabels();
    input.placeholder = t('bubble.inputPlaceholder');
    if (offset) pastLabel.textContent = t('bubble.historyTurn', { n: offset });
    approvalFeedback.placeholder = t('bubble.approvalFeedbackPlaceholder');
    newSessionBtn.textContent = t('bubble.newSession');
    newSessionBtn.title = t('bubble.newSessionTitle');
    addRefsBtn.title = t('bubble.addRefsTitle');
    screenPreviewLabel.textContent = t('bubble.screenPreview');
    updateCaptureButton();
    setWorkspacePath(currentWorkspacePath); // 未設定時的文字與 title 都是 i18n
    if (currentTask) setTask(currentTask.text, currentTask.labelKey); // 交辦列的前綴也要跟著換語言
    allowButton.textContent = t('common.allow');
    denyButton.textContent = t('common.deny');
    clearImages.textContent = t('bubble.removeImages');
    clearImages.title = t('bubble.removeImagesTitle');
    stop.textContent = t('bubble.stop');
    element.querySelectorAll<HTMLElement>('.bubble-resize').forEach((handle) => {
      handle.title = t('bubble.resizeTitle');
    });
    if (pendingImages.length) updateImagesBox();
  };
  applyStaticTexts();

  /* 徽章列的可調控制項:模型 / 推理力度 / 運行模式。
   * 用自繪選單而非原生 <select>——疊層視窗不可聚焦,原生下拉的行為不可靠
   * (同 setPointerCapture 靜默失敗的坑,見 CLAUDE.md 平台實證)。
   * 選單掛在泡泡內、絕對定位於該 chip 下方,點外面或選完即關。 */
  let agentMenu: HTMLElement | null = null;
  const closeAgentMenu = (): void => {
    agentMenu?.remove();
    agentMenu = null;
  };
  /* 徽章列的 chip 共用工廠(工作目錄與模型/力度/運行模式都用這顆)。
   * 用 function 宣告是為了提升——工作目錄 chip 在檔案上方就要建出來。 */
  function chip(text: string, title: string, onClick: (el: HTMLElement) => void): HTMLElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bubble-agent-chip';
    button.textContent = text;
    button.title = title;
    // 改用 pointerdown,才不會被根元素的關閉監聽搶先(見下方 openAgentMenu 的註解)
    button.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      event.preventDefault();
      // 已開著就當作切換關閉(再點同一顆 = 收起來)
      if (agentMenu) { closeAgentMenu(); return; }
      onClick(button);
    });
    return button;
  }
  const PERMISSIONS: AgentControlsInfo['permission'][] = ['readonly', 'plan', 'ask', 'auto'];
  const permissionLabel = (value: AgentControlsInfo['permission']): string => ({
    readonly: t('bubble.permReadonly'),
    plan: t('bubble.permPlan'),
    ask: t('bubble.permAsk'),
    auto: t('bubble.permAuto'),
  }[value]);

  function openAgentMenu(
    anchorEl: HTMLElement,
    items: { value: string; label: string; active: boolean }[],
    pick: (value: string) => void,
  ): void {
    closeAgentMenu();
    const menu = document.createElement('div');
    menu.className = 'bubble-agent-menu';
    for (const item of items) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = `bubble-agent-option${item.active ? ' active' : ''}`;
      option.textContent = item.label;
      // 選取走 pointerdown:泡泡根元素也監聽 pointerdown 來關選單,
      // 若這裡只擋 click,pointerdown 會先冒泡上去把選單移除,click 就再也不會觸發
      // (自驗用 .click() 直接呼叫跳過了 pointerdown,才會測起來正常、實際點卻沒反應)。
      option.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        event.preventDefault(); // 疊層視窗:避免按下時把焦點/拖曳行為帶走
        closeAgentMenu();
        pick(item.value);
      });
      menu.append(option);
    }
    // 定位:對齊 chip 左緣、置於其下方(座標相對泡泡,泡泡自身是 position: fixed)
    const chipRect = anchorEl.getBoundingClientRect();
    const bubbleRect = element.getBoundingClientRect();
    menu.style.left = `${Math.max(4, chipRect.left - bubbleRect.left)}px`;
    menu.style.top = `${chipRect.bottom - bubbleRect.top + 4}px`;
    element.append(menu);
    agentMenu = menu;
  }
  // 點泡泡任何其他地方就收起選單(選單自身的點擊已 stopPropagation)
  element.addEventListener('pointerdown', () => closeAgentMenu());

  function renderAgentControls(info: AgentControlsInfo | null): void {
    closeAgentMenu();
    agentControls.replaceChildren();
    agentControls.classList.toggle('open', !!info);
    if (!info) return;
    agentInfoText.textContent = ''; // 供應商改由下面的 chip 呈現(可點切換)

    // 供應商(換家 = 換 CLI,模型/力度/session 都不通用,由 renderer 端一併清掉)
    const kindChip = chip(agentKindLabels[info.kind], t('bubble.pickProvider'), (el) => {
      openAgentMenu(el, [
        ...Object.entries(agentKindLabels).map(([value, label]) => ({ value, label, active: info.kind === value })),
      ], (value) => {
        if (value === info.kind) return; // 沒換就不動,免得白白關掉 session
        options.onAgentChange?.({ kind: value as AgentControlsInfo['kind'] });
      });
    });
    kindChip.classList.add('provider');
    agentControls.append(kindChip);

    // 模型
    const current = info.models.find((m) => m.id === info.model);
    const modelChip = chip(current?.label ?? (info.model || t('bubble.modelDefault')), t('bubble.pickModel'), (el) => {
      // 「預設」= 不指定,交給 CLI 決定;把 CLI 實際會挑的那個標在後面才看得懂
      const cliDefault = info.models.find((m) => m.isDefault);
      openAgentMenu(el, [
        {
          value: '',
          label: cliDefault
            ? t('bubble.modelDefaultNamed', { name: cliDefault.label })
            : t('bubble.modelDefault'),
          active: !info.model,
        },
        ...info.models.map((m) => ({ value: m.id, label: m.label, active: m.id === info.model })),
      ], (value) => options.onAgentChange?.({ model: value }));
    });
    agentControls.append(modelChip);

    // 推理力度(依所選模型可用值;模型未知時用聯集)
    const efforts = current?.efforts ?? [...new Set(info.models.flatMap((m) => m.efforts))];
    if (efforts.length) {
      // 力度的預設值不是每家都給得出來(codex 讀得到全域設定,claude 無從得知)——
      // 知道才標,不知道就維持「預設力度」,不亂猜
      const defaultEffort = current?.defaultEffort
        ?? info.models.find((m) => m.defaultEffort)?.defaultEffort;
      const effortChip = chip(info.effort || t('bubble.effortDefault'), t('bubble.pickEffort'), (el) => {
        openAgentMenu(el, [
          {
            value: '',
            label: defaultEffort
              ? t('bubble.effortDefaultNamed', { name: defaultEffort })
              : t('bubble.effortDefault'),
            active: !info.effort,
          },
          ...efforts.map((e) => ({ value: e, label: e, active: e === info.effort })),
        ], (value) => options.onAgentChange?.({ effort: value }));
      });
      agentControls.append(effortChip);
    }

    // 運行模式(權限)
    const permChip = chip(permissionLabel(info.permission), t('bubble.pickPermission'), (el) => {
      // agy headless 無互動審批 → 不列 ask(main 端白名單也會擋,雙保險)
      const available = PERMISSIONS.filter((value) => value !== 'ask' || info.kind !== 'agy');
      openAgentMenu(el, available.map((value) => ({
        value, label: permissionLabel(value), active: value === info.permission,
      })), (value) => options.onAgentChange?.({ permission: value }));
    });
    permChip.classList.add(`perm-${info.permission}`);
    agentControls.append(permChip);
  }

  return {
    element,
    input,
    applyLocale: applyStaticTexts,
    isVisible: () => element.classList.contains('visible'),
    containsPoint: (x, y) => {
      if (!element.classList.contains('visible')) {
        // 收合後殘留的未讀狀態膠囊也要能互動(hover 重新展開、停 500ms 標已讀)
        if (!element.classList.contains('placed') || activity.classList.contains('read')) return false;
        const now = performance.now();
        if (!cachedActivityRect || now - cachedActivityRectAt > 100) {
          cachedActivityRect = activity.getBoundingClientRect();
          cachedActivityRectAt = now;
        }
        return x >= cachedActivityRect.left - 6 && x <= cachedActivityRect.right + 6 &&
          y >= cachedActivityRect.top - 6 && y <= cachedActivityRect.bottom + 6;
      }
      // getBoundingClientRect 會強制 layout,而 containsPoint 在游標輪詢/滑動中高頻呼叫:
      // 快取 100ms(泡泡位置與尺寸在這個尺度內幾乎不變;過期或剛 showAt 時才重量)
      const now = performance.now();
      if (!cachedRect || now - cachedRectAt > 100) {
        cachedRect = element.getBoundingClientRect();
        cachedRectAt = now;
      }
      // 角落圓點有一半伸出泡泡本體，命中範圍同步外擴。
      return x >= cachedRect.left - 20 && x <= cachedRect.right + 20 &&
        y >= cachedRect.top - 20 && y <= cachedRect.bottom + 28;
    },
    setPetName: (name) => {
      currentPetName = name;
      label.textContent = labelText();
    },
    setWorkspacePath,
    setScreenPreview,
    showAt,
    hide,
    destroy: () => {
      composerRevision++;
      setScreenPreview(null);
      finishResize?.();
      resizeObserver.disconnect();
      if (activityReadTimer) clearTimeout(activityReadTimer);
      if (element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      hide();
      element.remove();
    },
    isBusy: () => busy,
    isPinned: () => pinned,
    isResizing: () => resizing,
    beginTurn: (text) => {
      exitHistory();
      setScreenPreview(null);
      busy = true;
      setTask(text ?? null); // 這一輪交辦的內容;沒帶就清掉,免得留著上一輪的誤導
      setActivity('working', t('bubble.actRunning'));
      // 不清 input/附件、不 disable——佇列接續時使用者可能正在打下一句;
      // composer 的清空由「送出被接受」時的 clearComposer() 負責
      replyRaw = '';
      reply.replaceChildren(mdBox); // 清掉上一輪的錯誤列,保留 md 容器
      mdBox.innerHTML = '';
      reply.classList.remove('open');
      status.textContent = '';
      statusRow.classList.add('open');
    },
    resetProject: () => {
      exitHistory();
      composerRevision++;
      setScreenPreview(null);
      captureStatus.textContent = '';
      busy = false; replyRaw = ''; reply.replaceChildren(mdBox); mdBox.innerHTML = ''; reply.classList.remove('open');
      approvalRequestId = null; approvalBox.classList.remove('open'); statusRow.classList.remove('open');
      status.textContent = ''; setTask(null); activity.classList.remove('open');
      input.value = ''; history.length = 0; historyIndex = null; pendingImages = []; updateImagesBox();
      refsBox.replaceChildren(); refsBox.classList.remove('open');
    },
    clearComposer: () => {
      exitHistory();
      composerRevision++;
      captureStatus.textContent = '';
      // 這裡是「送出被 main 接受」的唯一時機(被拒收不會呼叫),歷史就在這收
      pushHistory(input.value);
      historyIndex = null;
      input.value = '';
      input.style.height = 'auto'; // 多行送出後收回單行高度
      pendingImages = [];
      updateImagesBox();
    },
    setQueue: (list) => {
      queueBox.replaceChildren();
      queueBox.classList.toggle('open', list.length > 0);
      if (list.length) {
        const head = document.createElement('div');
        head.className = 'sect-head';
        head.textContent = t('bubble.queueHeader', { n: list.length });
        queueBox.append(head);
      }
      list.forEach((item, index) => {
        const row = document.createElement('div');
        row.className = 'queue-row';
        const name = document.createElement('span');
        name.className = 'queue-text';
        name.textContent = `${index + 1}. ${item.text}${item.hasImages ? ' 📎' : ''}`;
        name.title = item.text;
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'queue-remove';
        remove.textContent = '✕';
        remove.title = t('bubble.removeQueuedTitle');
        remove.addEventListener('click', () => options.onRemoveQueued?.(item.id));
        row.append(name, remove);
        queueBox.append(row);
      });
    },
    showError: (message) => {
      // 不動 busy:進行中 turn 的 UI 不能被就地錯誤(如 workspace 未設定、佇列滿)誤終結
      setActivity('error', message);
      reply.classList.add('open');
      const line = document.createElement('div');
      line.className = 'reply-error';
      line.textContent = message;
      reply.append(line);
      reply.scrollTop = reply.scrollHeight;
    },
    setAgentControls: (info) => {
      renderAgentControls(info);
    },
    setAgentInfo: (text) => {
      agentInfoText.textContent = text ?? ''; // 整列的顯示不再跟著這行文字開關(工作目錄 chip 一直在)
    },
    setRefFiles: (list) => {
      refsBox.replaceChildren();
      refsBox.classList.toggle('open', list.length > 0);
      if (list.length) {
        const head = document.createElement('div');
        head.className = 'sect-head';
        head.textContent = t('bubble.refsHeader');
        refsBox.append(head);
      }
      for (const item of list) {
        const row = document.createElement('div');
        row.className = 'ref-row';
        const name = document.createElement('span');
        name.className = 'ref-name';
        name.textContent = `${item.isDir ? '📁' : '📄'} ${item.path.split('/').filter(Boolean).pop() ?? item.path}`;
        name.title = item.path; // hover 看完整路徑
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'ref-remove';
        remove.textContent = '✕';
        remove.title = t('bubble.removeRefTitle');
        remove.addEventListener('click', () => options.onRemoveRef?.(item.path));
        row.append(name, remove);
        refsBox.append(row);
      }
    },
    showApproval: (requestId, description) => {
      exitHistory();
      approvalRequestId = requestId;
      approvalText.textContent = description;
      approvalFeedback.value = '';
      approvalBox.classList.add('open');
      setActivity('approval', t('bubble.actAwaiting'));
    },
    hideApproval: (requestId) => {
      // 自己按鈕回覆時 approvalRequestId 已清空(answerApproval),這裡只處理「中控代答」的收合
      if (approvalRequestId !== requestId) return;
      approvalRequestId = null;
      approvalFeedback.blur(); // 同 answerApproval:收合前必須 blur,否則透明層卡在輸入模式
      approvalBox.classList.remove('open');
      approvalFeedback.value = '';
      setActivity('working', t('bubble.actControlHandled'));
    },
    appendText: (chunk) => {
      reply.classList.add('open');
      replyRaw += chunk;
      if (replyRaw.length > MAX_REPLY_CHARS) truncateReplyRaw();
      queueRenderReply();
    },
    restoreTranscript: (transcript) => {
      // 進行中的一輪永遠優先:重啟後的回填是非同步的,不能覆蓋已經開始串流的內容
      if (busy || replyRaw) return;
      setScreenPreview(transcript.screenPreview ?? null);
      if (transcript.user) pushHistory(transcript.user); // 重啟後 ↑ 至少叫得回上一句
      // 使用者那句改釘在交辦列(以前是塞進回覆當 markdown 引言,長輸出一捲就看不到了)
      setTask(transcript.user || null, 'bubble.lastChatYou');
      replyRaw = transcript.reply;
      if (!replyRaw) return; // 上次回覆是空的(如 agy 工具被拒的空 turn):不開回覆區,免得留一個空框
      reply.classList.add('open');
      queueRenderReply();
      reply.scrollTop = 0; // 回填的是舊內容,從頭看起(串流才需要跟到底)
    },
    setStatus: (text) => {
      status.textContent = text ?? '';
      if (busy) setActivity('working', text || t('bubble.actRunning'));
    },
    endTurn: (ok, errorMessage) => {
      busy = false;
      setActivity(ok ? 'done' : 'error', ok ? t('bubble.actDone') : (errorMessage || t('bubble.actFailed')));
      statusRow.classList.remove('open');
      status.textContent = '';
      approvalRequestId = null;
      approvalBox.classList.remove('open');
      if (!ok && errorMessage) {
        reply.classList.add('open');
        const line = document.createElement('div');
        line.className = 'reply-error';
        line.textContent = errorMessage;
        reply.append(line);
        reply.scrollTop = reply.scrollHeight;
      }
    },
  };
}
