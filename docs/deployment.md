# Cloudflare デプロイ & D1 データベース設定マニュアル

本ドキュメントでは、`node-inhand` モノリポ配下の両プロジェクト（バックエンド `apps/edge` / フロントエンド `apps/web`）を Cloudflare にデプロイする手順および Cloudflare D1 データベースの準備方法を説明します。

---

## 1. 事前準備 (Cloudflare ログイン)

初めてデプロイを行う場合、Cloudflare CLI (Wrangler) でログインが必要です。

```bash
npx wrangler login
```

ブラウザが開きますので、対象の Cloudflare アカウントで認証を許可してください。

---

## 2. バックエンド API (`apps/edge`) & Cloudflare D1 のセットアップ

`apps/edge` は Cloudflare Workers 上で動く Hono API サーバです。プロジェクトスナップショットの保存用に Cloudflare D1 データベースを使用します。

### ステップ 2.1: D1 データベースの作成

ターミナルで以下のコマンドを実行し、Cloudflare 上に D1 データベースを作成します。

```bash
pnpm --filter edge d1:create
```

実行成功時、ターミナルに以下のような出力が表示されます：

```text
[[d1_databases]]
binding = "DB"
database_name = "node-inhand-db"
database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

### ステップ 2.2: `apps/edge/wrangler.jsonc` の更新

発行された `database_id` を [apps/edge/wrangler.jsonc](file:///c:/Users/lutha/Documents/Code/node-inhand/apps/edge/wrangler.jsonc) の `"database_id"` フィールドに貼り付けます。

```jsonc
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "node-inhand-db",
      "database_id": "YOUR_ACTUAL_D1_DATABASE_ID", // ← ここを書き換え
      "migrations_dir": "migrations"
    }
  ]
```

### ステップ 2.3: マイグレーション（テーブル作成）の適用

データベースに `projects` テーブルを作成します。

* **本番環境 (Cloudflare D1) への適用:**
  ```bash
  pnpm --filter edge d1:migrate:prod
  ```
* **ローカル開発環境 (.wrangler) への適用:**
  ```bash
  pnpm --filter edge d1:migrate:local
  ```

### ステップ 2.4: バックエンドのデプロイ

```bash
pnpm deploy:edge
```

デプロイ完了後、`https://node-inhand-edge.<your-subdomain>.workers.dev` のような Workers URL が発行されます。

---

## 3. フロントエンド (`apps/web`) のセットアップ & デプロイ

`apps/web` は React + Vite で作成された Web IDE フロントエンドです。Cloudflare Pages へデプロイします。

### ステップ 3.1: 環境変数の設定

デプロイした `apps/edge` の Worker API URL を指定します。

`apps/web/.env` ファイルを作成（または CI/CD 環境変数 `VITE_EDGE_API_URL` に設定）:

```ini
VITE_EDGE_API_URL=https://node-inhand-edge.<your-subdomain>.workers.dev/api
```

### ステップ 3.2: ビルドとデプロイ

```bash
# フロントエンド単体デプロイ
pnpm deploy:web
```

> [!NOTE]
> WebContainer が要求する Cross-Origin Isolation ヘッダー (`COEP`, `COOP`) は、`apps/web/public/_headers` によりビルド成果物 `dist/_headers` に自動的含まれ、Cloudflare Pages 上で有効化されます。

---

## 4. 一括デプロイコマンド

両プロジェクトの準備完了後は、以下のルートコマンドでバックエンド・フロントエンドをまとめてデプロイできます。

```bash
pnpm deploy
```

---

## 5. ローカル開発・検証コマンド

* **全プロジェクトの開発サーバー起動:**
  ```bash
  pnpm dev
  ```
* **型チェック:**
  ```bash
  pnpm tsc
  ```
* **コードフォーマット・チェック (Biome):**
  ```bash
  pnpm check
  ```
