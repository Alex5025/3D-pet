/**
 * Agent 串接的跨程序共用型別(純 type,main / preload 均 import type,編譯期抹除)。
 * 對應 docs/AGENT-BRIDGE-DESIGN.md §3;跨 IPC 的 discriminated union 只維護這一份,避免雙份漂移。
 */

import type { ChatImage } from './chat';

export const agentKindLabels = {
  codex: 'Codex',
  claude: 'Claude',
  agy: 'Antigravity',
  'openai-api': 'OpenAI API',
  'claude-api': 'Claude API',
} as const;
export type AgentKind = keyof typeof agentKindLabels;

export function isAgentKind(value: unknown): value is AgentKind {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(agentKindLabels, value);
}

/** 權限等級:readonly=唯讀只回答(預設)/ ask=可寫工作目錄、危險操作經泡泡核准 / auto=自動執行並核准工具操作,不授予沙盒外權限(Codex) */
/** 權限等級。plan = 先出計畫不動手(Claude 有原生 permission-mode;Codex 無對應旗標,
 *  以唯讀沙盒 + 計畫指示模擬)。 */
export type AgentPermission = 'readonly' | 'plan' | 'ask' | 'auto';

export interface AgentBinding {
  kind: AgentKind;
  sessionId?: string;
  /** 模型名(空 = 該 CLI 的全域預設)。codex 例:gpt-5.6-sol;claude 例:claude-fable-5 或別名 opus */
  model?: string;
  /** 推理力度(空 = 預設):low / medium / high / xhigh / max(max 僅 claude 支援) */
  effort?: string;
  /** 權限等級(空 = readonly)。 */
  permission?: AgentPermission;
}

export type AgentEvent =
  | { kind: 'turnStart'; text: string } // 佇列任務開始執行(bridge 不發;僅 main 的 dispatcher 發,renderer 據此 beginTurn)
  | { kind: 'session'; sessionId: string } // 首個帶 session id 的事件;main 已回存 profile,renderer 僅供顯示用
  | { kind: 'thinking' } // 泡泡:「思考中…」
  | { kind: 'tool'; name: string } // 泡泡:「正在執行 ○○」(也用於「仍在執行…」看門狗提示)
  | { kind: 'screenCapture'; image: ChatImage } // AI 已讀取的截圖，同步顯示在泡泡預覽
  | { kind: 'text'; text: string } // 助手回覆文字(增量或整段)
  | { kind: 'approval'; requestId: string; description: string } // v2:泡泡顯示 允許/拒絕
  | { kind: 'approvalResolved'; requestId: string } // 審批已由任一 UI(泡泡/中控)回覆:非終結事件,renderer 只收合審批 UI,不得 endTurn
  | { kind: 'done'; ok: boolean } // 終結事件:每個 turn 恰有一個 done 或 error
  | { kind: 'error'; message: string };
