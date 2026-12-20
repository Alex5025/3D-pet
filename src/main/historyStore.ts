import Database from 'better-sqlite3';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, lstatSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ChatTranscript } from '../shared/chat';
import type { AgentBinding } from '../shared/agentEvents';
import { prepareUpgrade, type CharacterStore } from './characterStore';
import type { BootSettings, LiveSettings } from './settingsStore';
import { RETENTION_MS } from '../../scripts/storage-layout.mjs';

export const HISTORY_RETENTION_MS = RETENTION_MS;
export type TurnStatus = 'running' | 'completed' | 'failed' | 'interrupted';
export interface SavedTurn {
  id: string; petId: string; workspace: string; conversation: string; provider: string;
  user: string; reply: string; at: number; updatedAt: number; status: TurnStatus;
}
export class TurnConflictError extends Error {}

export function transientTurnFailure(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === 'string' && /^SQLITE_(BUSY|LOCKED|IOERR|FULL|CANTOPEN)(_|$)/.test(code);
}

interface PendingSettings { previous: string | null; next: string; }

/** 單一主程序擁有資料庫；renderer 只能透過既有 IPC 取得目前對話。 */
export class HistoryStore {
  private db: Database.Database | null = null;
  constructor(readonly filePath: string) {}
  private connection(): Database.Database {
    if (this.db) return this.db;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const db = new Database(this.filePath);
    try {
      // 使用 rollback journal，讓 ATTACH 的本地／共用資料庫可原子提交。
      db.pragma('journal_mode = DELETE');
      db.pragma('synchronous = FULL');
      db.pragma('busy_timeout = 5000');
      const version = db.pragma('user_version', { simple: true });
      if (version !== 0 && version !== 1 && version !== 2 && version !== 3) throw new Error('不支援的對話資料庫版本');
      const verify = version !== 3 ? prepareUpgrade(db, this.filePath, version) : undefined;
      db.transaction(() => {
        verify?.();
        db.exec(`
          CREATE TABLE IF NOT EXISTS conversations (petId TEXT NOT NULL, workspace TEXT NOT NULL, conversation TEXT NOT NULL, PRIMARY KEY(petId, workspace));
          CREATE TABLE IF NOT EXISTS turns (
            id TEXT PRIMARY KEY, petId TEXT NOT NULL, workspace TEXT NOT NULL, conversation TEXT NOT NULL, provider TEXT NOT NULL,
            user TEXT NOT NULL, reply TEXT NOT NULL, at INTEGER NOT NULL, updatedAt INTEGER NOT NULL, status TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS turns_lookup ON turns(petId, workspace, conversation, at);
          CREATE INDEX IF NOT EXISTS turns_age ON turns(at);
          CREATE INDEX IF NOT EXISTS idx_turns_provider ON turns(provider);
          CREATE TABLE IF NOT EXISTS settings_versions (id INTEGER PRIMARY KEY AUTOINCREMENT, content TEXT NOT NULL, at INTEGER NOT NULL);
          CREATE TABLE IF NOT EXISTS settings_pending (id INTEGER PRIMARY KEY CHECK(id=1), previous TEXT, next TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS imports (source TEXT PRIMARY KEY, at INTEGER NOT NULL);
          CREATE TABLE IF NOT EXISTS pet_projects (
            petId TEXT NOT NULL, workspace TEXT NOT NULL, vrmPath TEXT,
            isCurrent INTEGER NOT NULL, provider TEXT NOT NULL, sessionId TEXT,
            agent TEXT NOT NULL, PRIMARY KEY(petId, workspace)
          );
          CREATE TABLE IF NOT EXISTS live_settings (id INTEGER PRIMARY KEY CHECK(id=1), content TEXT NOT NULL);

        `);
        if (version !== 3) db.pragma('user_version = 3');
      }).immediate();
      this.db = db;
      return db;
    } catch (error) { db.close(); throw error; }
  }
  static readLiveSettings(filePath: string): LiveSettings | undefined {
    const db = new Database(filePath, { readonly: true, fileMustExist: true });
    try {
      const row = db.prepare('SELECT content FROM live_settings WHERE id=1').get() as { content: string } | undefined;
      return row ? JSON.parse(row.content) as LiveSettings : undefined;
    } finally { db.close(); }
  }
  liveSettings(): LiveSettings | undefined {
    const row = this.connection().prepare('SELECT content FROM live_settings WHERE id=1').get() as { content: string } | undefined;
    return row ? JSON.parse(row.content) as LiveSettings : undefined;
  }
  /** 舊表只在首次匯入時讀取；即時設定發布後不再以舊資料回填。 */
  importLiveSettings(settings: LiveSettings, validate: (settings: LiveSettings) => void): void {
    const db = this.connection();
    if (this.liveSettings()) return;
    const next = structuredClone(settings);
    const readBindings = () => db.prepare('SELECT petId,workspace,agent FROM pet_projects ORDER BY petId,workspace').all() as
      { petId: string; workspace: string; agent: string }[];
    const rows = readBindings();
    const unmatched = [];
    for (const row of rows) {
      const project = next.pets.find(p => p.id === row.petId)?.projects.find(p => p.workspacePath === row.workspace);
      if (project) project.agent = JSON.parse(row.agent) as AgentBinding;
      else unmatched.push(row);
    }
    validate(next);
    const content = JSON.stringify(next);
    db.transaction(() => {
      if (this.liveSettings()) return;
      if (JSON.stringify(readBindings()) !== JSON.stringify(rows)) throw new Error('舊綁定正在變更，請重試');
      db.prepare('INSERT INTO live_settings VALUES (1,?)').run(content);
      if (JSON.stringify(this.liveSettings()) !== content) throw new Error('即時設定讀回驗證失敗');
    }).immediate();
    if (unmatched.length) console.warn('[history] 保留未匹配的舊專案綁定', unmatched.length);
  }
  projectBinding(petId: string, workspace: string): AgentBinding | undefined {
    return this.liveSettings()?.pets.find(pet => pet.id === petId)?.projects.find(project => project.workspacePath === workspace)?.agent;
  }
  saveLiveSettings(settings: LiveSettings, characters?: CharacterStore, reset?: { petId: string; workspace: string }): void {
    const db = this.connection();
    let attached = false;
    const localContent = characters?.hasChanges ? undefined : JSON.stringify(settings);
    try {
      if (characters?.hasChanges) {
        db.prepare('ATTACH DATABASE ? AS shared').run(characters.filePath);
        attached = true;
        db.pragma('shared.journal_mode = DELETE');
        db.pragma('shared.synchronous = FULL');
      }
      const committed = db.transaction(() => {
        const finish = attached ? characters!.writeInTransaction(db, 'shared', documents => {
          for (const pet of settings.pets) {
            const doc = documents.get(pet.id);
            if (doc) pet.name = doc.parameters.name;
          }
        }) : () => {};
        const content = localContent ?? JSON.stringify(settings);
        const previous = db.prepare('SELECT content FROM live_settings WHERE id=1').get() as { content: string } | undefined;
        if (previous?.content !== content) {
          if (previous) {
            const prior = JSON.parse(previous.content) as LiveSettings;
            for (const pet of prior.pets) {
              // 移除僅解除目前對話索引，保留原時間及歷史回合。
              if (!settings.pets.some(p => p.id === pet.id)) db.prepare('DELETE FROM conversations WHERE petId=?').run(pet.id);
            }
          }
          if (previous) db.prepare('INSERT INTO settings_versions(content,at) VALUES (?,?)').run(previous.content, Date.now());
          db.prepare('INSERT INTO live_settings VALUES (1,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content').run(content);
          db.exec('DELETE FROM settings_versions WHERE id NOT IN (SELECT id FROM settings_versions ORDER BY id DESC LIMIT 2)');
        }
        if (reset) this.newConversation(reset.petId, reset.workspace);
        return finish;
      }).immediate();
      committed();
    } finally {
      if (attached) {
        try { db.exec('DETACH DATABASE shared'); }
        catch (error) {
          // 關閉污染的連線，下次重新開啟。已提交的操作不可因清理錯誤而重送。
          this.db = null;
          console.error('[history] 解除附庫失敗', error);
          try { db.close(); } catch (closeError) { console.error('[history] 關閉連線失敗', closeError); }
        }
      }
    }
  }
  // 僅終態寫入失敗時使用。與實例資料庫同目錄，不能依賴已鎖住的連線。
  private get pendingDir(): string { return `${this.filePath}.pending`; }
  private pendingPath(id: string): string {
    return join(this.pendingDir, createHash('sha256').update(id).digest('hex') + '.json');
  }
  preserveTurn(turn: SavedTurn): void {
    if (turn.status === 'running') throw new Error('僅保存待寫回合終態');
    mkdirSync(this.pendingDir, { recursive: true, mode: 0o700 });
    if (!lstatSync(this.pendingDir).isDirectory()) throw new Error('待寫目錄無效');
    const path = this.pendingPath(turn.id);
    const temporary = join(this.pendingDir, randomUUID() + '.tmp');
    try {
      const { id, petId, workspace, conversation, provider, user, reply, at, updatedAt, status } = turn;
      writeFileSync(temporary, JSON.stringify({ id, petId, workspace, conversation, provider, user, reply, at, updatedAt, status }),
        { flag: 'wx', mode: 0o600, flush: true });
      renameSync(temporary, path);
    } finally {
      if (existsSync(temporary)) unlinkSync(temporary);
    }
  }
  acknowledgeTurn(id: string): void {
    try {
      if (lstatSync(this.pendingDir).isDirectory()) unlinkSync(this.pendingPath(id));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[history] 待寫回合已提交，暫存清理失敗');
    }
  }
  private pendingTurns(now: number): SavedTurn[] {
    if (!existsSync(this.pendingDir)) return [];
    if (!lstatSync(this.pendingDir).isDirectory()) throw new Error('待寫目錄無效');
    const turns: SavedTurn[] = [];
    for (const entry of readdirSync(this.pendingDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const path = join(this.pendingDir, entry.name);
      if (/^[a-f0-9-]{36}\.tmp$/.test(entry.name)) { unlinkSync(path); continue; }
      if (!/^[a-f0-9]{64}\.json$/.test(entry.name)) continue;
      try {
        const turn = JSON.parse(readFileSync(path, 'utf8')) as SavedTurn;
        if (![turn.id, turn.petId, turn.workspace, turn.conversation, turn.provider, turn.user, turn.reply].every(v => typeof v === 'string')
          || this.pendingPath(turn.id) !== path || !Number.isSafeInteger(turn.at) || !Number.isSafeInteger(turn.updatedAt)
          || turn.updatedAt < turn.at || !['completed', 'failed', 'interrupted'].includes(turn.status)) throw new Error();
        if (turn.at < now - HISTORY_RETENTION_MS) this.acknowledgeTurn(turn.id);
        else turns.push(turn);
      } catch { console.error('[history] 待寫回合無法讀取，保留原檔'); }
    }
    return turns.sort((a, b) => a.at - b.at || a.updatedAt - b.updatedAt);
  }
  initialize(now = Date.now()): void {
    const db = this.connection();
    // 先回放，再判定未完成回合。仍待寫的終態不可被標成中斷。
    const pending = new Set<string>();
    for (const turn of this.pendingTurns(now)) {
      try {
        this.saveTurn(turn);
        this.acknowledgeTurn(turn.id);
      } catch (error) {
        if (error instanceof TurnConflictError) this.acknowledgeTurn(turn.id);
        else pending.add(turn.id);
        console.error('[history] 待寫回合復原失敗');
      }
    }
    db.transaction(() => {
      const interrupt = db.prepare("UPDATE turns SET status='interrupted', updatedAt=? WHERE id=? AND status='running'");
      for (const row of db.prepare("SELECT id FROM turns WHERE status='running'").all() as { id: string }[]) {
        if (!pending.has(row.id)) interrupt.run(now, row.id);
      }
    }).immediate();
    this.prune(now);
  }
  prune(now = Date.now()): void {
    this.connection().prepare('DELETE FROM turns WHERE at < ?').run(now - HISTORY_RETENTION_MS);
    this.pendingTurns(now);
  }
  conversation(petId: string, workspace: string): string {
    const db = this.connection();
    const current = db.prepare('SELECT conversation FROM conversations WHERE petId=? AND workspace=?')
      .get(petId, workspace) as { conversation: string } | undefined;
    if (current) return current.conversation;
    const row = db.prepare(`INSERT INTO conversations VALUES (?,?,?) ON CONFLICT(petId,workspace)
      DO UPDATE SET conversation=conversations.conversation RETURNING conversation`).get(petId, workspace, randomUUID()) as { conversation: string } | undefined;
    if (!row) throw new Error('建立目前對話失敗');
    return row.conversation;
  }
  newConversation(petId: string, workspace: string): string {
    const id = randomUUID();
    this.connection().prepare('INSERT INTO conversations VALUES (?, ?, ?) ON CONFLICT(petId,workspace) DO UPDATE SET conversation=excluded.conversation').run(petId, workspace, id);
    return id;
  }
  saveTurn(turn: SavedTurn): void {
    if (!['running', 'completed', 'failed', 'interrupted'].includes(turn.status)
      || !Number.isFinite(turn.updatedAt) || turn.updatedAt < turn.at) throw new Error('回合狀態或時間無效');
    const result = this.connection().prepare(`INSERT INTO turns VALUES (@id,@petId,@workspace,@conversation,@provider,@user,@reply,@at,@updatedAt,@status)
      ON CONFLICT(id) DO UPDATE SET reply=excluded.reply, updatedAt=excluded.updatedAt, status=excluded.status
      WHERE petId=excluded.petId AND workspace=excluded.workspace AND conversation=excluded.conversation
        AND provider=excluded.provider AND user=excluded.user AND at=excluded.at
        AND ((status='running' AND (updatedAt<excluded.updatedAt OR
          (updatedAt=excluded.updatedAt AND (excluded.status!='running' OR reply=excluded.reply))))
          OR (status=excluded.status AND updatedAt=excluded.updatedAt AND reply=excluded.reply))`).run(turn);
    if (result.changes !== 1) throw new TurnConflictError('回合版本或終態衝突');
  }
  latest(petId: string, workspace: string, now = Date.now()): ChatTranscript | null {
    return this.turnAt(petId, workspace, 0, now);
  }
  /** 由新到舊讀取目前對話，查詢不會建立對話索引。 */
  turnAt(petId: string, workspace: string, offset: number, now = Date.now()): ChatTranscript | null {
    if (!Number.isSafeInteger(offset) || offset < 0) return null;
    const row = this.connection().prepare(`SELECT user,reply,at FROM turns
      WHERE petId=@petId AND workspace=@workspace AND at>=@cutoff AND conversation=(
        SELECT conversation FROM conversations WHERE petId=@petId AND workspace=@workspace
      ) ORDER BY at DESC, rowid DESC LIMIT 1 OFFSET @offset`)
      .get({ petId, workspace, cutoff: now - HISTORY_RETENTION_MS, offset }) as ChatTranscript | undefined;
    return row ?? null;
  }
  /** YAML 原子替換前先記錄意圖；只有確認檔案已發布，才把前一版加入版本表。 */
  prepareSettings(previous: string | null, next: string): void {
    this.connection().prepare('INSERT INTO settings_pending VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET previous=excluded.previous,next=excluded.next').run(previous, next);
  }
  reconcileSettings(actual: string | null): void {
    const db = this.connection();
    db.transaction(() => {
      const pending = db.prepare('SELECT previous,next FROM settings_pending WHERE id=1').get() as PendingSettings | undefined;
      if (!pending) return;
      if (actual !== pending.next && actual !== pending.previous) throw new Error('設定寫入中斷後檔案又被修改；請先確認 app.yaml，原版本仍保留在資料庫');
      if (actual === pending.next && pending.previous !== null && pending.previous !== actual) {
        db.prepare('INSERT INTO settings_versions(content,at) VALUES (?,?)').run(pending.previous, Date.now());
        db.exec('DELETE FROM settings_versions WHERE id NOT IN (SELECT id FROM settings_versions ORDER BY id DESC LIMIT 2)');
      }
      db.exec('DELETE FROM settings_pending');
    }).immediate();
  }
  /** 舊 JSON 只有最後一輪；逐檔交易、來源去重，來源壞掉時保留並回報。 */
  importLegacy(runtime: string, boot: BootSettings, now = Date.now()): void {
    const db = this.connection();
    for (const pet of boot.pets) for (const project of pet.projects) {
      const key = createHash('sha256').update(JSON.stringify([pet.id, project.workspacePath])).digest('hex');
      const safeId = !/[\\/\0]/.test(pet.id);
      const candidates = [join(runtime, 'transcripts', `${key}.json`), join(runtime, 'transcripts', `${pet.id}.json`)];
      // 舊的寵物單檔只可歸到當時選取的專案，不能複製到其他專案。
      const selectedSingle = safeId && pet.workspacePath === project.workspacePath && existsSync(candidates[1]);
      const source = existsSync(candidates[0]) ? candidates[0] : selectedSingle ? candidates[1] : undefined;
      if (!source || db.prepare('SELECT 1 FROM imports WHERE source=?').get(source)) continue;
      const raw = JSON.parse(readFileSync(source, 'utf8')) as Partial<ChatTranscript> & { petId?: string; workspacePath?: string };
      if ((raw.petId !== undefined && raw.petId !== pet.id)
        || (raw.workspacePath !== undefined && raw.workspacePath !== project.workspacePath)) throw new Error('舊對話來源與角色或專案不符');
      if (typeof raw.user !== 'string' || typeof raw.reply !== 'string' || typeof raw.at !== 'number' || !Number.isFinite(raw.at)) throw new Error(`舊對話紀錄無效：${source}`);
      db.transaction(() => {
        if (db.prepare('SELECT 1 FROM imports WHERE source=?').get(source)) return;
        if (raw.at! >= now - HISTORY_RETENTION_MS) this.saveTurn({ id: `legacy-${createHash('sha256').update(source).digest('hex')}`, petId: pet.id, workspace: project.workspacePath,
          conversation: this.conversation(pet.id, project.workspacePath), provider: project.agent?.kind ?? 'codex', user: raw.user!, reply: raw.reply!, at: raw.at!, updatedAt: raw.at!, status: 'completed' });
        const imported = db.prepare('INSERT OR IGNORE INTO imports VALUES (?,?)');
        imported.run(source, now);
        if (selectedSingle) imported.run(candidates[1], now);
      }).immediate();
    }
  }
  importFromMarker(runtime: string, boot: BootSettings): void {
    const marker = join(runtime, 'migration-source.json');
    if (existsSync(marker)) {
      const record = JSON.parse(readFileSync(marker, 'utf8')) as { source?: unknown };
      if (typeof record.source !== 'string') throw new Error('遷移來源紀錄無效');
      this.importLegacy(record.source, boot);
    }
    // 安裝版及更早的遷移流程可能仍有本地 JSON。
    this.importLegacy(runtime, boot);
  }
  close(): void { this.db?.close(); this.db = null; }
}
