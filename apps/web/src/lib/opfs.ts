import type { WebContainer } from '@webcontainer/api';

declare global {
  interface FileSystemDirectoryHandle {
    entries(): AsyncIterableIterator<
      [string, FileSystemDirectoryHandle | FileSystemFileHandle]
    >;
  }
}

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', '.next']);
const PROJECTS_DIR = 'projects';
const META_FILE = '_meta.json';

// --- プロジェクトメタデータ ---

export interface ProjectMeta {
  projectId: string;
  projectName: string;
  updatedAt: number;
}

// --- ヘルパー: projectsルートハンドルの取得 ---

async function getProjectsRoot(): Promise<FileSystemDirectoryHandle | null> {
  if (!navigator.storage?.getDirectory) return null;
  const opfsRoot = await navigator.storage.getDirectory();
  return opfsRoot.getDirectoryHandle(PROJECTS_DIR, { create: true });
}

async function getProjectHandle(
  projectId: string,
): Promise<FileSystemDirectoryHandle | null> {
  const projectsRoot = await getProjectsRoot();
  if (!projectsRoot) return null;
  return projectsRoot.getDirectoryHandle(projectId, { create: true });
}

// --- メタデータ読み書き ---

async function writeProjectMeta(
  projectHandle: FileSystemDirectoryHandle,
  meta: ProjectMeta,
): Promise<void> {
  const fileHandle = await projectHandle.getFileHandle(META_FILE, {
    create: true,
  });
  const writable = await fileHandle.createWritable();
  await writable.write(JSON.stringify(meta));
  await writable.close();
}

async function readProjectMeta(
  projectHandle: FileSystemDirectoryHandle,
): Promise<ProjectMeta | null> {
  try {
    const fileHandle = await projectHandle.getFileHandle(META_FILE);
    const file = await fileHandle.getFile();
    const text = await file.text();
    return JSON.parse(text) as ProjectMeta;
  } catch {
    return null;
  }
}

// --- VFS → OPFS 保存（プロジェクト単位） ---

/**
 * WebContainer の VFS から OPFS の /projects/<projectId>/ へファイルを同期（保存）
 */
export async function saveVfsToOpfs(
  container: WebContainer,
  projectId: string,
  projectName: string,
  dirPath = '/',
): Promise<void> {
  const projectHandle = await getProjectHandle(projectId);
  if (!projectHandle) {
    console.warn('[OPFS] Cannot get project directory handle.');
    return;
  }

  // メタデータの書き込み
  await writeProjectMeta(projectHandle, {
    projectId,
    projectName,
    updatedAt: Date.now(),
  });

  async function syncDir(
    vfsPath: string,
    currentOpfsHandle: FileSystemDirectoryHandle,
  ) {
    const entries = await container.fs.readdir(vfsPath, {
      withFileTypes: true,
    });

    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name) || entry.name === META_FILE) continue;

      const fullVfsPath =
        vfsPath === '/' ? `/${entry.name}` : `${vfsPath}/${entry.name}`;

      if (entry.isDirectory()) {
        const subDirHandle = await currentOpfsHandle.getDirectoryHandle(
          entry.name,
          { create: true },
        );
        await syncDir(fullVfsPath, subDirHandle);
      } else {
        const content = await container.fs.readFile(fullVfsPath);
        const fileHandle = await currentOpfsHandle.getFileHandle(entry.name, {
          create: true,
        });
        const writable = await fileHandle.createWritable();
        await writable.write(content as BufferSource);
        await writable.close();
      }
    }
  }

  await syncDir(dirPath, projectHandle);
  console.log(`[OPFS] Project "${projectName}" (${projectId}) saved.`);
}

// --- OPFS → VFS 復元（プロジェクト単位） ---

/**
 * OPFS の /projects/<projectId>/ から WebContainer の VFS へファイルを復元
 */
export async function restoreVfsFromOpfs(
  container: WebContainer,
  projectId: string,
): Promise<boolean> {
  const projectHandle = await getProjectHandle(projectId);
  if (!projectHandle) return false;

  try {
    let fileCount = 0;

    async function restoreDir(
      opfsHandle: FileSystemDirectoryHandle,
      currentVfsPath: string,
    ) {
      for await (const [name, handle] of opfsHandle.entries()) {
        if (IGNORE_DIRS.has(name) || name === META_FILE) continue;

        const targetVfsPath =
          currentVfsPath === '/' ? `/${name}` : `${currentVfsPath}/${name}`;

        if (handle.kind === 'directory') {
          await container.fs.mkdir(targetVfsPath).catch(() => {});
          await restoreDir(handle, targetVfsPath);
        } else if (handle.kind === 'file') {
          const file = await handle.getFile();
          const buffer = await file.arrayBuffer();
          await container.fs.writeFile(targetVfsPath, new Uint8Array(buffer));
          fileCount++;
        }
      }
    }

    await restoreDir(projectHandle, '/');
    return fileCount > 0;
  } catch (err) {
    console.error('[OPFS] Restore failed:', err);
    return false;
  }
}

// --- プロジェクト一覧 ---

/**
 * OPFS に保存されている全プロジェクトのメタ情報を取得
 * 旧形式データ（ルート直下保存）が存在する場合は自動的に `default-project` へマイグレーション
 */
export async function listOpfsProjects(): Promise<ProjectMeta[]> {
  if (!navigator.storage?.getDirectory) return [];
  try {
    const opfsRoot = await navigator.storage.getDirectory();

    // 旧形式マイグレーションチェック
    await migrateLegacyData(opfsRoot);

    const projectsRoot = await opfsRoot.getDirectoryHandle(PROJECTS_DIR, {
      create: true,
    });
    const projects: ProjectMeta[] = [];

    for await (const [name, handle] of projectsRoot.entries()) {
      if (handle.kind !== 'directory') continue;
      const meta = await readProjectMeta(handle);
      if (meta) {
        projects.push(meta);
      } else {
        // メタデータがない場合、ディレクトリ名からフォールバック
        projects.push({
          projectId: name,
          projectName: name,
          updatedAt: 0,
        });
      }
    }

    // 更新日時の降順でソート
    projects.sort((a, b) => b.updatedAt - a.updatedAt);
    return projects;
  } catch (err) {
    console.error('[OPFS] Failed to list projects:', err);
    return [];
  }
}

// --- プロジェクト削除 ---

/**
 * OPFS 上の特定プロジェクトを削除
 */
export async function deleteOpfsProject(projectId: string): Promise<void> {
  const projectsRoot = await getProjectsRoot();
  if (!projectsRoot) return;
  try {
    await projectsRoot.removeEntry(projectId, { recursive: true });
    console.log(`[OPFS] Project "${projectId}" deleted.`);
  } catch (err) {
    console.warn(`[OPFS] Failed to delete project "${projectId}":`, err);
  }
}

// --- VFS クリア ---

/**
 * WebContainer 内の VFS のルートディレクトリ以下のすべてのファイルを消去
 */
export async function clearVfs(container: WebContainer): Promise<void> {
  try {
    const entries = await container.fs.readdir('/', { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = `/${entry.name}`;
      await container.fs
        .rm(fullPath, { recursive: true, force: true })
        .catch((err) => {
          console.warn(`[VFS] Failed to remove entry ${fullPath}:`, err);
        });
    }
    console.log('[VFS] Container filesystem cleared.');
  } catch (err) {
    console.error('[VFS] Clear filesystem failed:', err);
  }
}

// --- 旧形式データのマイグレーション ---

/**
 * OPFS ルート直下に旧形式のファイルが存在する場合、
 * /projects/default-project/ へ自動移行する
 */
async function migrateLegacyData(
  opfsRoot: FileSystemDirectoryHandle,
): Promise<void> {
  let hasLegacyFiles = false;
  const legacyEntryNames: string[] = [];

  for await (const [name, handle] of opfsRoot.entries()) {
    if (name === PROJECTS_DIR) continue;
    if (handle.kind === 'file' || handle.kind === 'directory') {
      hasLegacyFiles = true;
      legacyEntryNames.push(name);
    }
  }

  if (!hasLegacyFiles) return;

  console.log(
    '[OPFS] Legacy data detected. Migrating to projects/default-project...',
  );

  const projectsRoot = await opfsRoot.getDirectoryHandle(PROJECTS_DIR, {
    create: true,
  });
  const defaultProject = await projectsRoot.getDirectoryHandle(
    'default-project',
    { create: true },
  );

  // package.jsonからプロジェクト名を取得
  let projectName = 'ローカル保存プロジェクト';
  try {
    const pkgHandle = await opfsRoot.getFileHandle('package.json');
    const file = await pkgHandle.getFile();
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (typeof parsed.name === 'string' && parsed.name.trim() !== '') {
      projectName = parsed.name;
    }
  } catch {
    // package.json が存在しない、またはパース失敗
  }

  // エントリを再帰的にコピー
  async function copyDir(
    srcHandle: FileSystemDirectoryHandle,
    destHandle: FileSystemDirectoryHandle,
    names: string[],
  ) {
    for (const name of names) {
      try {
        // ディレクトリを試行
        const srcDir = await srcHandle.getDirectoryHandle(name);
        const destDir = await destHandle.getDirectoryHandle(name, {
          create: true,
        });
        const childNames: string[] = [];
        for await (const [childName] of srcDir.entries()) {
          childNames.push(childName);
        }
        await copyDir(srcDir, destDir, childNames);
      } catch {
        // ファイルとして試行
        try {
          const srcFileHandle = await srcHandle.getFileHandle(name);
          const file = await srcFileHandle.getFile();
          const buffer = await file.arrayBuffer();
          const destFileHandle = await destHandle.getFileHandle(name, {
            create: true,
          });
          const writable = await destFileHandle.createWritable();
          await writable.write(buffer);
          await writable.close();
        } catch (err) {
          console.warn(`[OPFS] Migration: failed to copy "${name}":`, err);
        }
      }
    }
  }

  await copyDir(opfsRoot, defaultProject, legacyEntryNames);

  // メタデータ書き込み
  await writeProjectMeta(defaultProject, {
    projectId: 'default-project',
    projectName,
    updatedAt: Date.now(),
  });

  // 旧エントリの削除
  for (const name of legacyEntryNames) {
    await opfsRoot.removeEntry(name, { recursive: true }).catch(() => {});
  }

  console.log('[OPFS] Migration completed.');
}
