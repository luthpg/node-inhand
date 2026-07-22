import type { WebContainer } from '@webcontainer/api';

const EDGE_API_ENDPOINT =
  import.meta.env.VITE_EDGE_API_URL || 'http://localhost:8787/api';
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', '.next']);

export interface ProjectSnapshot {
  projectId: string;
  projectName?: string;
  files: Record<string, string>; // パス -> テキスト内容
  updatedAt: number;
}

export interface CloudProjectSummary {
  projectId: string;
  projectName: string;
  updatedAt: number;
}

/**
 * WebContainer 内の全テキストファイルを抽出してオブジェクトに変換
 */
async function exportVfsToSnapshot(
  container: WebContainer,
  projectId: string,
  projectName: string,
): Promise<ProjectSnapshot> {
  const files: Record<string, string> = {};

  async function walk(dirPath: string) {
    const entries = await container.fs.readdir(dirPath, {
      withFileTypes: true,
    });

    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name)) continue;
      const fullPath =
        dirPath === '/' ? `/${entry.name}` : `${dirPath}/${entry.name}`;

      if (entry.isDirectory()) {
        await walk(fullPath);
      } else {
        try {
          // バイナリ以外のテキストファイルを収集
          const content = await container.fs.readFile(fullPath, 'utf-8');
          files[fullPath] = content;
        } catch {
          // バイナリ等の読込失敗はスキップ
        }
      }
    }
  }

  await walk('/');
  return { projectId, projectName, files, updatedAt: Date.now() };
}

/**
 * Cloudflare Workers エッジサーバーへスナップショットを送信
 */
export async function syncToCloud(
  container: WebContainer,
  projectId: string,
  projectName: string,
): Promise<boolean> {
  try {
    const snapshot = await exportVfsToSnapshot(
      container,
      projectId,
      projectName,
    );
    const res = await fetch(`${EDGE_API_ENDPOINT}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshot),
    });

    return res.ok;
  } catch (err) {
    console.error('[CloudSync] Upload failed:', err);
    return false;
  }
}

/**
 * Cloudflare Workers エッジサーバーからスナップショットを取得して VFS に書き込み
 */
export async function pullFromCloud(
  container: WebContainer,
  projectId: string,
): Promise<boolean> {
  try {
    const res = await fetch(`${EDGE_API_ENDPOINT}/sync/${projectId}`);
    if (!res.ok) return false;

    const snapshot: ProjectSnapshot = await res.json();

    for (const [filePath, content] of Object.entries(snapshot.files)) {
      // 親ディレクトリの作成
      const parentDir = filePath.substring(0, filePath.lastIndexOf('/'));
      if (parentDir && parentDir !== '/') {
        await container.fs
          .mkdir(parentDir, { recursive: true })
          .catch(() => {});
      }
      await container.fs.writeFile(filePath, content);
    }

    return true;
  } catch (err) {
    console.error('[CloudSync] Download failed:', err);
    return false;
  }
}

/**
 * クラウドに保存されている全プロジェクト一覧を取得
 */
export async function listCloudProjects(): Promise<CloudProjectSummary[]> {
  try {
    const res = await fetch(`${EDGE_API_ENDPOINT}/projects`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data as { projects: CloudProjectSummary[] }).projects ?? [];
  } catch (err) {
    console.error('[CloudSync] List projects failed:', err);
    return [];
  }
}

/**
 * クラウド上の特定プロジェクトを削除
 */
export async function deleteCloudProject(projectId: string): Promise<boolean> {
  try {
    const res = await fetch(`${EDGE_API_ENDPOINT}/sync/${projectId}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch (err) {
    console.error('[CloudSync] Delete project failed:', err);
    return false;
  }
}
