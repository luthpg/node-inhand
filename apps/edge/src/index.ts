import { Hono } from 'hono';
import { cors } from 'hono/cors';

export interface ProjectSnapshot {
  projectId: string;
  projectName?: string;
  files: Record<string, string>;
  updatedAt: number;
}

export type Bindings = {
  DB?: D1Database;
};

const app = new Hono<{ Bindings: Bindings }>();

// CORS ミドルウェアの設定
app.use('*', cors());

// メモリ内のプロジェクト保存マップ（D1未バインド時の開発・デモ用フォールバック）
const projectStore = new Map<string, ProjectSnapshot>();

const routes = app
  .get('/', (c) => {
    return c.text('Cloud Backend Ready');
  })
  // 保存済み全プロジェクトの一覧を返却
  .get('/api/projects', async (c) => {
    if (c.env?.DB != null) {
      const { results } = await c.env.DB.prepare(
        'SELECT project_id, project_name, updated_at FROM projects ORDER BY updated_at DESC',
      ).all<{ project_id: string; project_name: string; updated_at: number }>();

      const projects = results.map((p) => ({
        projectId: p.project_id,
        projectName: p.project_name || p.project_id,
        updatedAt: p.updated_at,
      }));
      return c.json({ success: true, projects });
    }

    const projects = Array.from(projectStore.values()).map((p) => ({
      projectId: p.projectId,
      projectName: p.projectName || p.projectId,
      updatedAt: p.updatedAt,
    }));
    return c.json({ success: true, projects });
  })
  // 特定プロジェクトのスナップショット取得
  .get('/api/sync/:projectId', async (c) => {
    const projectId = c.req.param('projectId');

    if (c.env?.DB != null) {
      const row = await c.env.DB.prepare(
        'SELECT project_id, project_name, files, updated_at FROM projects WHERE project_id = ?',
      )
        .bind(projectId)
        .first<{
          project_id: string;
          project_name: string;
          files: string;
          updated_at: number;
        }>();

      if (row == null) {
        return c.json({ success: false, message: 'Project not found' }, 404);
      }

      return c.json({
        projectId: row.project_id,
        projectName: row.project_name,
        files: JSON.parse(row.files),
        updatedAt: row.updated_at,
      });
    }

    const snapshot = projectStore.get(projectId);
    if (snapshot == null) {
      return c.json({ success: false, message: 'Project not found' }, 404);
    }
    return c.json(snapshot);
  })
  // プロジェクトスナップショットの保存
  .post('/api/sync', async (c) => {
    try {
      const body = await c.req.json<ProjectSnapshot>();
      if (body?.projectId == null) {
        return c.json({ success: false, message: 'Invalid projectId' }, 400);
      }

      const updatedAt = body.updatedAt || Date.now();
      const projectName = body.projectName || body.projectId;
      const filesJson = JSON.stringify(body.files || {});

      if (c.env?.DB != null) {
        await c.env.DB.prepare(
          `INSERT INTO projects (project_id, project_name, files, updated_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(project_id) DO UPDATE SET
             project_name = excluded.project_name,
             files = excluded.files,
             updated_at = excluded.updated_at`,
        )
          .bind(body.projectId, projectName, filesJson, updatedAt)
          .run();

        return c.json({ success: true });
      }

      projectStore.set(body.projectId, {
        ...body,
        projectName,
        updatedAt,
      });
      return c.json({ success: true });
    } catch (err) {
      return c.json({ success: false, message: (err as Error).message }, 500);
    }
  })
  // プロジェクトの削除
  .delete('/api/sync/:projectId', async (c) => {
    const projectId = c.req.param('projectId');

    if (c.env?.DB != null) {
      const result = await c.env.DB.prepare(
        'DELETE FROM projects WHERE project_id = ?',
      )
        .bind(projectId)
        .run();
      return c.json({ success: result.success });
    }

    const deleted = projectStore.delete(projectId);
    return c.json({ success: deleted });
  });

export type AppType = typeof routes;

export default app;
