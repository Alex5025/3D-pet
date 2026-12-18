import type { ChatImage } from '../../shared/chat';
import type { AgentModelInfo, AgentProvider } from './types';
import type { PetToolsHub } from './petToolsHub';
import {
  ApiStreamError, createApiProvider, createHttpError, validateEndpoint, loadCommonTunables, readSse,
  type ApiCommonConfig, type ApiWire, type SessionStore, type ToolCallReq,
} from './apiShared';

/**
 * OpenAiApiProvider:OpenAI 相容 Chat Completions(POST {base}/chat/completions,stream:true SSE,function calling)。
 * 相容目標:OpenAI、Docker Model Runner(http://localhost:12434/engines/v1)、Ollama(…:11434/v1)、LM Studio、vLLM…
 * env(名稱固定,見 docs/design/design-api-mode.md):OPENAI_API_KEY / OPENAI_BASE_URL(預設 https://api.openai.com/v1)/ OPENAI_MODEL
 */

export const OPENAI_DEFAULT_BASE_URL = 'https://api.openai.com/v1';

export function loadOpenAiApiConfig(env: NodeJS.ProcessEnv = process.env): ApiCommonConfig {
  return {
    ...loadCommonTunables(env),
    baseUrl: (env['OPENAI_BASE_URL'] || OPENAI_DEFAULT_BASE_URL).replace(/\/+$/, ''),
    apiKey: env['OPENAI_API_KEY'] || undefined,
    model: env['OPENAI_MODEL'] || undefined,
  };
}

/* ── wire types(只列用到的)── */
type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
interface OpenAiToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export type OpenAiMessage =
  | { role: 'user'; content: string | ContentPart[] }
  | { role: 'assistant'; content: string | null; tool_calls?: OpenAiToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

const dataUrl = (i: ChatImage): string => `data:${i.mimeType};base64,${i.data}`;

function createOpenAiWire(config: ApiCommonConfig): ApiWire<OpenAiMessage> {
  const headers = (): Record<string, string> => ({ 'Content-Type': 'application/json', ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}) });

  return {
    // 官方端點必須有 key;自訂 base URL(本機模型伺服器)通常不需要,不擋。
    missingConfig(model) {
      if (!model) return 'OPENAI_MODEL';
      if (!config.apiKey && config.baseUrl === OPENAI_DEFAULT_BASE_URL) return 'OPENAI_API_KEY';
      return null;
    },

    async *stream(req, signal, touch) {
      const body: Record<string, unknown> = { model: req.model, stream: true, messages: [{ role: 'system', content: req.system }, ...req.history] };
      if (req.tools.length) body['tools'] = req.tools.map((d) => ({ type: 'function', function: { name: d.name, description: d.description, parameters: d.parameters } }));
      if (req.maxTokens) body['max_tokens'] = req.maxTokens;   // TODO: 新款推理模型要 max_completion_tokens;依模型/伺服器切換
      const reasoning = ({ low: 'low', medium: 'medium', high: 'high', xhigh: 'high' } as Record<string, string>)[req.effort ?? ''];
      if (reasoning) body['reasoning_effort'] = reasoning;      // TODO: 僅部分模型接受,本機伺服器常 400 → 依模型能力表決定

      const res = await fetch(validateEndpoint(`${config.baseUrl}/chat/completions`), { method: 'POST', signal, redirect: 'error', headers: headers(), body: JSON.stringify(body) });
      if (!res.ok || !res.body) throw await createHttpError(res);

      let content = '';
      let finish: string | null = null;
      const parts = new Map<number, { id: string; name: string; args: string }>();   // tool_calls 以 index 分片,arguments 要自己拼
      let isComplete = false;
      for await (const { data } of readSse(res.body, touch)) {
        if (data === '[DONE]') { isComplete = true; break; }
        let json: { error?: { message?: string }; choices?: { delta?: { content?: string | null; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[] };
        try { json = JSON.parse(data); } catch { throw new ApiStreamError('無效的 SSE JSON'); }
        if (json.error) throw new ApiStreamError(json.error.message ?? 'stream error');
        const choice = json.choices?.[0];
        if (!choice) continue;
        if (choice.delta?.content) { content += choice.delta.content; yield { type: 'text', text: choice.delta.content }; }
        for (const d of choice.delta?.tool_calls ?? []) {
          const current = parts.get(d.index) ?? { id: '', name: '', args: '' };
          if (d.id) current.id = d.id;
          if (d.function?.name) current.name += d.function.name;
          if (d.function?.arguments) current.args += d.function.arguments;
          parts.set(d.index, current);
        }
        if (choice.finish_reason) finish = choice.finish_reason;
      }
      if (!isComplete) throw new ApiStreamError('API 串流提前結束');
      const calls: ToolCallReq[] = [...parts.entries()].sort((a, b) => a[0] - b[0]).map(([i, p]) => {
        const id = p.id || `call_${i}_${Date.now()}`;   // 部分本機伺服器不給 id
        try { return { id, name: p.name, args: p.args ? JSON.parse(p.args) as Record<string, unknown> : {} }; }
        catch { return { id, name: p.name, args: {}, argsError: 'invalid JSON arguments' }; }
      });
      const assistant: OpenAiMessage = { role: 'assistant', content: content || null,
        ...(calls.length ? { tool_calls: calls.map((c) => ({ id: c.id, type: 'function' as const, function: { name: c.name, arguments: JSON.stringify(c.args) } })) } : {}) };
      yield { type: 'end', assistant, calls, isTruncated: finish === 'length' };
    },

    userMessage(text, images) {
      if (!images.length) return { role: 'user', content: text };
      return { role: 'user', content: [{ type: 'text', text }, ...images.map((i): ContentPart => ({ type: 'image_url', image_url: { url: dataUrl(i) } }))] };
    },
    assistantText: (text) => ({ role: 'assistant', content: text }),

    toolResults(results) {
      const out: OpenAiMessage[] = results.map((r) => ({ role: 'tool', tool_call_id: r.call.id, content: r.text }));
      // tool 訊息不能帶圖 → 截圖以「緊接在所有 tool 訊息之後」的 user 訊息補給模型
      for (const r of results) if (r.image) out.push({ role: 'user', content: [{ type: 'text', text: `(${r.call.name} 的截圖)` }, { type: 'image_url', image_url: { url: dataUrl(r.image) } }] });
      return out;
    },
    isCutPoint: (m) => m.role === 'user',

    async listModels(): Promise<AgentModelInfo[]> {
      const res = await fetch(validateEndpoint(`${config.baseUrl}/models`), { redirect: 'error', headers: headers(), signal: AbortSignal.timeout(config.idleTimeoutMilliseconds) });
      if (!res.ok) throw await createHttpError(res);
      const json = await res.json() as { data?: { id: string }[] };
      return (json.data ?? []).map((m) => ({ id: m.id, label: m.id, efforts: [], isDefault: m.id === config.model }));
      // TODO: efforts=[] 時設定面板的力度選單行為待確認(可能要隱藏);/models 不回能力資訊 → 需內建白名單。
    },
  };
}

export function createOpenAiApiProvider(
  hub: PetToolsHub | null = null,
  options: { config?: ApiCommonConfig; store?: SessionStore<OpenAiMessage> } = {},
): AgentProvider {
  const config = options.config ?? loadOpenAiApiConfig();
  return createApiProvider<OpenAiMessage>({ kind: 'openai-api', wire: createOpenAiWire(config), config, hub, store: options.store });
}
