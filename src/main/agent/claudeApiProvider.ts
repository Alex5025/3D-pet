import type { ChatImage } from '../../shared/chat';
import type { AgentModelInfo, AgentProvider } from './types';
import type { PetToolsHub } from './petToolsHub';
import {
  ApiStreamError, createApiProvider, createHttpError, validateEndpoint, loadCommonTunables, readSse,
  type ApiCommonConfig, type ApiWire, type SessionStore, type ToolCallReq,
} from './apiShared';

/**
 * ClaudeApiProvider:Anthropic Messages API(POST {base}/v1/messages,stream:true SSE,tool_use)。
 * env(名稱固定,見 docs/design/design-api-mode.md):ANTHROPIC_API_KEY / ANTHROPIC_BASE_URL(預設 https://api.anthropic.com)/ ANTHROPIC_MODEL
 *
 * CLI 僅繼承 cliEnvironment 白名單。主程序保留 API 憑證供本供應商使用。
 */

export const ANTHROPIC_DEFAULT_BASE_URL = 'https://api.anthropic.com';
const ANTHROPIC_VERSION = '2023-06-01';   // TODO: 確認目前建議版本;需要新功能(如 beta)時再用 anthropic-beta header

export function loadClaudeApiConfig(env: NodeJS.ProcessEnv = process.env): ApiCommonConfig {
  return {
    ...loadCommonTunables(env),
    baseUrl: (env['ANTHROPIC_BASE_URL'] || ANTHROPIC_DEFAULT_BASE_URL).replace(/\/+$/, ''),
    apiKey: env['ANTHROPIC_API_KEY'] || undefined,
    model: env['ANTHROPIC_MODEL'] || undefined,
  };
}

/* ── wire types ── */
type AnthropicBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; source: { type: 'base64'; media_type: string; data: string } }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: AnthropicBlock[]; is_error?: boolean }
  | { type: 'thinking'; thinking: string; signature: string }       // 啟用 thinking 後,下一輪必須原樣回傳(含 signature)
  | { type: 'redacted_thinking'; data: string };
export interface AnthropicMessage { role: 'user' | 'assistant'; content: string | AnthropicBlock[] }

const imageBlock = (i: ChatImage): AnthropicBlock => ({ type: 'image', source: { type: 'base64', media_type: i.mimeType, data: i.data } });
/** effort → thinking 預算(TODO: 新款模型可能改用 adaptive/effort 參數,依實際模型文件調整)。 */
const THINKING_BUDGET: Record<string, number> = { low: 1024, medium: 4096, high: 10_000, xhigh: 20_000, max: 32_000 };

function messagesUrl(base: string): string {
  return base.endsWith('/v1') ? `${base}/messages` : `${base}/v1/messages`;   // 容忍使用者把 /v1 寫進 base URL
}

function createAnthropicWire(config: ApiCommonConfig): ApiWire<AnthropicMessage> {
  const headers = (): Record<string, string> => ({
    'Content-Type': 'application/json', 'anthropic-version': ANTHROPIC_VERSION,
    ...(config.apiKey ? { 'x-api-key': config.apiKey } : {}),
  });

  return {
    missingConfig(model) {
      if (!model) return 'ANTHROPIC_MODEL';
      if (!config.apiKey && config.baseUrl === ANTHROPIC_DEFAULT_BASE_URL) return 'ANTHROPIC_API_KEY';
      return null;
    },

    async *stream(req, signal, touch) {
      // CLI 的別名(opus/sonnet/haiku)API 不認得:設定面板切到 claude-api 時 renderer 會清掉 model(換家即清),
      // 但保險起見 TODO: 若 req.model 是別名 → 以 listModels() 或內建對照表解析成完整 id。
      const budget = THINKING_BUDGET[req.effort ?? ''];
      const body: Record<string, unknown> = {
        model: req.model, stream: true, system: req.system, messages: req.history,
        max_tokens: Math.max(req.maxTokens ?? 8192, budget ? budget + 4096 : 0),   // max_tokens 為必填;thinking 時須大於 budget
        ...(budget ? { thinking: { type: 'enabled', budget_tokens: budget } } : {}),
        ...(req.tools.length ? { tools: req.tools.map((d) => ({ name: d.name, description: d.description, input_schema: d.parameters })) } : {}),
      };
      // TODO: system 改成 [{type:'text', text, cache_control:{type:'ephemeral'}}] 啟用 prompt caching(長對話省錢)

      const res = await fetch(validateEndpoint(messagesUrl(config.baseUrl)), { method: 'POST', signal, redirect: 'error', headers: headers(), body: JSON.stringify(body) });
      if (!res.ok || !res.body) throw await createHttpError(res);

      type StreamBlock = AnthropicBlock & { _json?: string };
      const blocks = new Map<number, StreamBlock>();
      let stop: string | null = null;
      let isComplete = false;
      for await (const { data } of readSse(res.body, touch)) {
        let event: { type: string; index?: number; content_block?: StreamBlock; delta?: Record<string, unknown>; error?: { message?: string } };
        try { event = JSON.parse(data); } catch { throw new ApiStreamError('無效的 SSE JSON'); }
        if (event.type === 'message_stop') { isComplete = true; break; }
        switch (event.type) {
          case 'content_block_start': {                       // text / tool_use / thinking
            const block = { ...event.content_block! } as StreamBlock;
            if (block.type === 'text') block.text = '';
            if (block.type === 'tool_use') block._json = '';
            if (block.type === 'thinking') { block.thinking = ''; block.signature = ''; yield { type: 'thinking' }; }
            blocks.set(event.index!, block);
            break;
          }
          case 'content_block_delta': {
            const block = blocks.get(event.index!);
            const delta = event.delta ?? {};
            if (!block) break;
            if (delta['type'] === 'text_delta' && block.type === 'text') { const text = String(delta['text']); block.text += text; yield { type: 'text', text: text }; }
            else if (delta['type'] === 'input_json_delta' && block.type === 'tool_use') block._json += String(delta['partial_json']);
            else if (delta['type'] === 'thinking_delta' && block.type === 'thinking') { block.thinking += String(delta['thinking']); yield { type: 'thinking' }; }
            else if (delta['type'] === 'signature_delta' && block.type === 'thinking') block.signature += String(delta['signature']);
            break;
          }
          case 'message_delta': stop = (event.delta?.['stop_reason'] as string | undefined) ?? stop; break;
          case 'error': throw new ApiStreamError(event.error?.message ?? 'stream error');   // 例:overloaded_error 會在串流中途出現
          default: break;   // message_start / content_block_stop / message_stop / ping
        }
      }
      if (!isComplete) throw new ApiStreamError('API 串流提前結束');
      const ordered = [...blocks.entries()].sort((left, right) => left[0] - right[0]).map(([, block]) => block);
      const calls: ToolCallReq[] = [];
      const content: AnthropicBlock[] = [];
      for (const block of ordered) {
        if (block.type === 'text') { if (block.text) content.push(block); }               // 空 text 區塊會被 API 拒絕
        else if (block.type === 'tool_use') {
          let input: Record<string, unknown> = {}; let argsError: string | undefined;
          try { input = block._json ? JSON.parse(block._json) as Record<string, unknown> : {}; } catch { argsError = 'invalid JSON arguments'; }
          content.push({ type: 'tool_use', id: block.id, name: block.name, input });
          calls.push({ id: block.id, name: block.name, args: input, argsError });
        } else { const { _json, ...rest } = block; void _json; content.push(rest as AnthropicBlock); }
      }
      yield { type: 'end', assistant: { role: 'assistant', content: content.length ? content : [{ type: 'text', text: '(no output)' }] }, calls, isTruncated: stop === 'max_tokens' };
    },

    userMessage(text, images) {
      return { role: 'user', content: images.length ? [...images.map(imageBlock), { type: 'text', text }] : text };
    },
    assistantText: (text) => ({ role: 'assistant', content: text }),

    // Anthropic:同一 assistant 訊息的所有 tool_use,結果必須放在「下一則單一 user 訊息」,tool_result 區塊在最前;
    // tool_result 的 content 可直接含 image(不需像 OpenAI 另補 user 訊息)。
    toolResults(results) {
      return [{ role: 'user', content: results.map((r): AnthropicBlock => ({
        type: 'tool_result', tool_use_id: r.call.id, is_error: r.isError || undefined,
        content: [{ type: 'text', text: r.text }, ...(r.image ? [imageBlock(r.image)] : [])],
      })) }];
    },
    isCutPoint: (m) => m.role === 'user' && typeof m.content === 'string' || (m.role === 'user' && Array.isArray(m.content) && !m.content.some((block) => block.type === 'tool_result')),

    async listModels(): Promise<AgentModelInfo[]> {
      const base = config.baseUrl.endsWith('/v1') ? config.baseUrl : `${config.baseUrl}/v1`;
      const res = await fetch(validateEndpoint(`${base}/models`), { redirect: 'error', headers: headers(), signal: AbortSignal.timeout(config.idleTimeoutMilliseconds) });
      if (!res.ok) throw await createHttpError(res);
      const json = await res.json() as { data?: { id: string; display_name?: string }[] };
      const efforts = ['low', 'medium', 'high', 'xhigh', 'max'];   // 對映 thinking 預算;TODO 非推理模型應給 []
      return (json.data ?? []).map((m) => ({ id: m.id, label: m.display_name ?? m.id, efforts, isDefault: m.id === config.model }));
    },
  };
}

export function createClaudeApiProvider(
  hub: PetToolsHub | null = null,
  options: { config?: ApiCommonConfig; store?: SessionStore<AnthropicMessage> } = {},
): AgentProvider {
  const config = options.config ?? loadClaudeApiConfig();
  return createApiProvider<AnthropicMessage>({ kind: 'claude-api', wire: createAnthropicWire(config), config, hub, store: options.store });
}
