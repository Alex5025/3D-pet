import { roleContext } from '../subagents';
import { runtimeLayout } from '../runtimeStorage';
import type { AgentKind, AgentProvider } from './types';
import type { PetToolsHub } from './petToolsHub';
import { createClaudeProvider } from './claudeProvider';
import { createCodexProvider } from './codexProvider';
import { createOpenAiApiProvider } from './openaiApiProvider';
import { createClaudeApiProvider } from './claudeApiProvider';
import { createAgyProvider } from './agyProvider';
import { createMockProvider } from './mockProvider';

/** VRM_PET_AGENT_MOCK=1 時全部給 MockProvider(UI 鏈路驗證不耗額度)。 */
export function createProviders(hub: PetToolsHub | null): Record<AgentKind, AgentProvider> {
  if (process.env['VRM_PET_AGENT_MOCK']) {
    return { codex: createMockProvider('codex'), claude: createMockProvider('claude'), agy: createMockProvider('agy'),
      'openai-api': createMockProvider('openai-api'), 'claude-api': createMockProvider('claude-api') };
  }
  // agy(Antigravity)v1 不接寵物工具 MCP:無逐 turn mcp-config 旗標,全域 settings.json 不碰
  return { codex: createCodexProvider(hub, undefined, workspace => roleContext(runtimeLayout().runtime, workspace)), claude: createClaudeProvider(hub), agy: createAgyProvider(),
      'openai-api': createOpenAiApiProvider(hub), 'claude-api': createClaudeApiProvider(hub) };
}
