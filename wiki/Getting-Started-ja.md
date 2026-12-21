# はじめに

## 3D-pet とは

3D-pet は macOS／Windows 向けの VRM デスクトップペットシステムです。各ペットに Codex、Claude Code、Antigravity、作業ディレクトリ、モデル、推論レベル、権限、性格を設定できます。会話だけでなく、コード編集、テスト実行、ドキュメント作成も行えます。

## 必要環境

- macOS（Apple Silicon で動作確認済み）または Windows 11 x64
- Node.js 22.24.0（CI） / 24.15+（24.x） / 26+
- npm
- 次のうち少なくとも一つをインストールしてログイン済みであること：
  - OpenAI Codex CLI
  - Claude Code CLI
  - Antigravity `agy` CLI
- 利用権限を確認した `.vrm` モデルと `.vrma` モーション

AI 機能はローカル CLI のサブスクリプション認証を利用します。API キーを repository に保存しないでください。

## インストールと起動

```bash
git clone https://github.com/Alex5025/3D-pet.git
cd 3D-pet
npm ci
npm run dev
```

パッケージ版は Windows で NSIS `.exe` を実行し、macOS では DMG の `VRM Pet.app` を Applications にコピーします。Node.js は不要です。未署名のテスト版は SmartScreen／Gatekeeper の警告対象になるため、公開版では各プラットフォームの署名が必要です。

起動すると透明なデスクトップオーバーレイにキャラクターが表示されます。ポインターをペットに重ねると操作でき、離すと透明部分へのクリックは背後のアプリへ通過します。

## 初期設定

1. ペットを右クリックするか Tray メニューを開きます。
2. **設定 → 作業（AI アシスタント）**を開きます。
3. Codex または Claude Code を選択します。
4. モデル、推論レベル、権限を設定します。
5. 作業ディレクトリを選ぶか、新規ペット用の既定ディレクトリを使用します。
6. 必要に応じてペットの性格を設定します。
7. VRM を `models/` に置くか、メニューから選択します。

## 基本操作

| 操作 | 動作 |
|---|---|
| 左ドラッグ | ペットを移動 |
| 右ドラッグ | ペットを回転 |
| マウスホイール | ペットを拡大・縮小 |
| ペットにホバー | 会話バブルを表示 |
| Enter | メッセージを送信 |
| Shift+↑ / Shift+↓ | 入力欄で前後の会話を表示。Esc で最新の会話に戻る |
| Shift+Enter | 改行 |
| 光る受信ウィンドウへドロップ | 参照追加、VRM 交換、VRMA 再生 |
| バブルの 📎 | システムダイアログで参照ファイル／フォルダを追加（Windows の安定した代替手段） |

## 動作確認

```bash
npm run typecheck
npm run build
npm run test:ci
```

インストーラーを作るには macOS で `npm run dist:mac`、Windows で `npm run dist:win` を実行します。

インストーラーは `release/<バージョン>/<プラットフォーム>/` に出力します。ローカルには検証済みの最新リリースだけを残します。自動削除の対象は同じプラットフォームの旧版の展開済みディレクトリだけです。新版のインストーラーとチェックサムを確認してから旧版のパッケージを手動で削除します。

サブスクリプション枠を消費せず agent パイプラインを確認するには：

```bash
VRM_PET_DATA_DIR=$(mktemp -d) VRM_PET_AGENT_SELFTEST=1 npm run dev
```

## 次に読むページ

- [ユーザーガイド](User-Guide-ja)
- [アーキテクチャと開発](Architecture-ja)
