import type { WebContainer } from '@webcontainer/api';

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', '.next']);

/**
 * WebContainer の VFS から OPFS へファイルを再帰的に同期（保存）
 */
export async function saveVfsToOpfs(
  container: WebContainer,
  dirPath = '/',
): Promise<void> {
  if (!navigator.storage?.getDirectory) {
    console.warn('OPFS is not supported in this environment.');
    return;
  }

  const opfsRoot = await navigator.storage.getDirectory();

  async function syncDir(
    vfsPath: string,
    currentOpfsHandle: FileSystemDirectoryHandle,
  ) {
    const entries = await container.fs.readdir(vfsPath, {
      withFileTypes: true,
    });

    for (const entry of entries) {
      if (IGNORE_DIRS.has(entry.name)) continue;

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
        await writable.write(content);
        await writable.close();
      }
    }
  }

  await syncDir(dirPath, opfsRoot);
  console.log('[OPFS] Local sync completed.');
}

/**
 * OPFS から WebContainer の VFS へファイルを復元
 */
export async function restoreVfsFromOpfs(
  container: WebContainer,
): Promise<boolean> {
  if (!navigator.storage?.getDirectory) return false;

  try {
    const opfsRoot = await navigator.storage.getDirectory();
    let fileCount = 0;

    async function restoreDir(
      opfsHandle: FileSystemDirectoryHandle,
      currentVfsPath: string,
    ) {
      // @ts-expect-error (FileSystemDirectoryHandle entries async iterator)
      for await (const [name, handle] of opfsHandle.entries()) {
        if (IGNORE_DIRS.has(name)) continue;

        const targetVfsPath =
          currentVfsPath === '/' ? `/${name}` : `${currentVfsPath}/${name}`;

        if (handle.kind === 'directory') {
          await container.fs.mkdir(targetVfsPath).catch(() => {});
          await restoreDir(handle as FileSystemDirectoryHandle, targetVfsPath);
        } else if (handle.kind === 'file') {
          const file = await (handle as FileSystemFileHandle).getFile();
          const buffer = await file.arrayBuffer();
          await container.fs.writeFile(targetVfsPath, new Uint8Array(buffer));
          fileCount++;
        }
      }
    }

    await restoreDir(opfsRoot, '/');
    return fileCount > 0;
  } catch (err) {
    console.error('[OPFS] Restore failed:', err);
    return false;
  }
}
