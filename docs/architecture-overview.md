# モバイル対応 Local-First ブラウザ完結型IDE アーキテクチャ構成書

## 1. システム概要と設計思想

本構成は、重いコード実行用APIサーバー（`node-pty`等）を排除した**「CodeMirror 6 + WebContainer + VFS（Local-First）」**をベースにしつつ、iOS Safari等のストレージ消去（ITPルールやメモリ圧迫時のクラッシュ）への対策として**「Cloudflare連携によるバックグラウンド自動同期」**を統合したハイブリッド・アーキテクチャです。

実行環境自体はWebAssembly（WebContainer）により完全にブラウザ上で完結させることでサーバー代を最小限に抑えつつ、ファイルの永続化・バックアップをCloudflare（Workers + D1/KV/R2）に委任することで、Gitのコミットログを汚すことなくiOSでも安全かつ高速なモバイルIDE環境を提供します。

---

## 2. 全体アーキテクチャ図

```
[ Mobile Browser Client (iOS / Android) ]
  │
  ├── 【1. Editor & UI Layer】
  │     ├── CodeMirror 6 (Mobile-optimized Editor, Virtual Keyboards)
  │     ├── xterm.js (Terminal Window)
  │     └── File Tree Component (UI)
  │
  ├── 【2. Runtime Layer (WebContainer)】
  │     ├── WebAssembly-based Virtual Linux / Node.js Engine
  │     ├── In-Memory POSIX File System
  │     ├── Process 1: Bash / jsh (Terminal Process)
  │     ├── Process 2: typescript-language-server (TS LSP)
  │     └── Toolchain: node, npm/pnpm, git
  │
  ├── 【3. Local Storage & VFS Layer】
  │     └── IndexedDB / OPFS (Instant Local Cache & Offline Access)
  │           │
  │           ▼ Auto Sync (Debounce / Non-blocking Stream)
  │
  └── 【4. Cloud Persistence Layer (Cloudflare)】
        └── Cloudflare Workers (Sync API)
              ├── Cloudflare D1 / KV (File Tree & Metadata)
              └── Cloudflare R2 (Large File Assets / Snapshots)
```

---

## 3. 各要件に対する実現方式

### 3.1. モバイル端末のブラウザで使えるIDE
* **エディタ選定（CodeMirror 6）**:
  * Monaco Editorと比較して軽量であり、モバイルのソフトキーボード、タッチ操作、IME入力のハンドリングに優れています。
* **モバイルUI最適化**:
  * **Virtual Input Bar**: モバイルキーボード上部に `Tab`, `Esc`, `Ctrl`, `{`, `}`, `->` などの特殊キー補助バーを配置。
  * **画面レイアウト**: モバイルの狭い画面を考慮し、エディタ・ターミナル・ファイルツリーをタブおよびスライド式ドロワーで切替表示。

### 3.2. (WS/Stream) TypeScript LSP の利用
* **WebContainer内でのLSP実行**:
  * WebContainer上の仮想Node.js環境内で `typescript-language-server` をバックグラウンドプロセスとして起動します（`webcontainer.spawn('typescript-language-server', ['--stdio'])`）。
* **通信モデル（In-Memory WebSocket / Stream Bridge）**:
  * WebContainerのプロセスSTDIO（`process.input` / `process.output`）を、ブラウザ内の仮想WebSocketオブジェクトまたはStreamプロキシにブリッジ通信させます。
  * CodeMirror 6側のLSPクライアント拡張（例: `cm-lsp` や JSON-RPCクライアント）と通信し、補完・型エラー診断（Diagnostics）・ホバー表示を実現します。
* **型定義のロード**:
  * `node_modules/@types` もWebContainer内のファイルシステムに存在するため、高度な型補完・解析がWebAssembly上で高速動作します。

### 3.3. Node.js や Git が使える Bash 機能の提供
* **ターミナル実行環境 (WebContainer)**:
  * WebContainerの標準機能により、WebAssembly上で軽量なPOSIX互換シェル（`jsh` / `bash`）を動かします。
  * `node`, `npm`, `pnpm` などのNode.jsツールチェーンが追加設定なしで動作します。
* **Git機能**:
  * WebContainer内部の `git` コマンド、あるいはフロントエンドで直接組み込める `isomorphic-git` を併用して、WebAssembly/VFS上でリポジトリの `clone`, `commit`, `push` 等を完結させます。
  * **Gitコミットの分離**: 自動保存はCloudflare側に送信するため、明示的にユーザーが操作した時のみGitコミット/Pushが作成され、コミットログを荒らしません。
* **UI統合**:
  * **xterm.js** をターミナルUIとして組み込み、WebContainerシェルプロセスの入出力ストリームをパイプ接続します。

### 3.4. ファイルツリーの2段階永続性 (Local VFS + Cloudflare Sync)
* **iOS Safari特有の課題と解決策**:
  * iOSの7日間のITPストレージ自動消去や、Wasmメモリ圧迫時のタブ強制終了によるVFS破損対策として、Cloudflareへの自動バックアップ（Sync）を実施します。
* **2段階同期アーキテクチャ**:
  1. **ローカル即時保存（IndexedDB / OPFS）**:
     * エディタの編集内容をミリ秒単位でIndexedDB/OPFSに保存（Local-First）。超高速なレスポンスとオフライン動作を担保。
  2. **Cloudflareクラウド自動保存（Workers + D1 / KV / R2）**:
     * エディタの変更（ChangeSet）をフックし、入力が止まって1〜2秒後（Debounce）にバックグラウンドでCloudflare Workersへ非同期送信。
     * 軽量テキスト・ファイルツリーメタデータは **Cloudflare D1 / KV**、大きなファイルや作業スナップショットは **Cloudflare R2** に保存。
  3. **リカバリフロー**:
     * iOSでタブがクラッシュ・消去された場合、起動時にCloudflareから最新のプロジェクトスナップショットを自動取得してWebContainerに再マウント。

---

## 4. コンポーネント間連携フロー

1. **起動・リカバリフェーズ**:
   * ローカル（IndexedDB）または Cloudflare Workers から最新のファイルツリーを取得 ➔ `WebContainer` へ `mount()`。
   * `WebContainer` 内で `typescript-language-server` プロセスを起動。
2. **編集・LSP・バックグラウンド同期フェーズ**:
   * ユーザーが CodeMirror 6 で入力 ➔ 変更がLSPプロセスへ送信されリアルタイム補完。
   * 入力後 1〜2 秒のDebounceタイマー発火 ➔ Local VFS (IndexedDB) と Cloudflare API へ同時にバックグラウンド保存。
3. **コマンド実行フェーズ**:
   * ユーザーが xterm.js で `npm test` や `node index.js` 等を入力 ➔ WebContainer内のシェルプロセスで実行 ➔ 結果を xterm.js へストリーミング描画。
4. **明示的 Git フェーズ**:
   * ユーザーがターミナルで `git commit` / `git push` を実行 ➔ 本物のGitリポジトリへコミットを送信（Cloudflare自動保存ログとは分離）。

---

## 5. 技術スタックまとめ

| 役割 | 採用技術 | 備考 |
|---|---|---|
| **Code Editor** | CodeMirror 6 | モバイルキーボード・タッチ最適化 |
| **Terminal UI** | xterm.js + @xterm/addon-fit | モバイルレスポンシブ対応 |
| **Runtime / Execution** | WebContainer API | Wasm上のNode.js/Bash実行環境 |
| **Language Server** | typescript-language-server | WebContainer内部プロセス |
| **Language Server Bridge** | vscode-jsonrpc / Custom Stream Adapter | STDIO ↔ CodeMirror 通信ブリッジ |
| **Local VFS Cache** | IndexedDB / OPFS | Local-First高速キャッシュ |
| **Cloud Persistence / Sync** | Cloudflare Workers + D1 / KV / R2 | iOS消去対策・コミットログを汚さない自動同期 |
| **Git Engine** | WebContainer Git / isomorphic-git | 手動操作時のみリモートGit連携 |

