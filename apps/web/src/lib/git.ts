import type { WebContainer } from '@webcontainer/api';
import { Buffer } from 'buffer';
import git from 'isomorphic-git';
import http from 'isomorphic-git/http/web';

export type GitStatusType = 'MODIFIED' | 'UNTRACKED' | 'STAGED' | 'DELETED';

export interface FileGitStatus {
  filepath: string;
  status: GitStatusType;
}

export interface GitAuthor {
  name: string;
  email: string;
}

export interface CommitLog {
  oid: string;
  message: string;
  author: GitAuthor;
  timestamp: number;
}

export interface RemoteOptions {
  url: string;
  ref?: string;
  token?: string;
  corsProxy?: string;
}

interface GitStat {
  isDirectory: () => boolean;
  isFile: () => boolean;
  isSymbolicLink: () => boolean;
  type: string;
  size: number;
  mode: number;
  mtimeMs: number;
  ctimeMs: number;
  uid: number;
  gid: number;
  ino: number;
  dev: number;
  nlink: number;
}

type FileOptions = string | { encoding?: string } | undefined;
type LocalBufferEncoding =
  | 'ascii'
  | 'utf8'
  | 'utf-8'
  | 'utf16le'
  | 'ucs2'
  | 'ucs-2'
  | 'base64'
  | 'latin1'
  | 'binary'
  | 'hex';

// isomorphic-git 内部で Node.js の Buffer を使用するためグローバルに注入
if (
  typeof (globalThis as unknown as { Buffer: typeof Buffer }).Buffer ===
  'undefined'
) {
  (globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}

// パスの先頭にある `/` や `./` を正しく除去して WebContainer 互換にするヘルパー
function cleanPath(p: string): string {
  if (!p) return '.';
  const cleaned = p.replace(/^\/+/, '').replace(/^\.\/+/, '');
  return cleaned === '' ? '.' : cleaned;
}

function getGitFs(container: WebContainer) {
  const fs = container.fs;

  // Node.js 互換の Stat オブジェクトを返却する stat 実装
  const statImpl = async (path: string): Promise<GitStat> => {
    const targetPath = cleanPath(path);

    // 1. ディレクトリかどうか確認
    try {
      await fs.readdir(targetPath);
      return {
        type: 'directory',
        mode: 0o040777, // S_IFDIR
        size: 0,
        mtimeMs: Date.now(),
        ctimeMs: Date.now(),
        uid: 1,
        gid: 1,
        ino: 1,
        dev: 1,
        nlink: 1,
        isDirectory: () => true,
        isFile: () => false,
        isSymbolicLink: () => false,
      };
    } catch {
      // ディレクトリではない
    }

    // 2. ファイルかどうか確認
    try {
      const content = await fs.readFile(targetPath);
      return {
        type: 'file',
        mode: 0o100666, // S_IFREG
        size: content.byteLength,
        mtimeMs: Date.now(),
        ctimeMs: Date.now(),
        uid: 1,
        gid: 1,
        ino: 1,
        dev: 1,
        nlink: 1,
        isDirectory: () => false,
        isFile: () => true,
        isSymbolicLink: () => false,
      };
    } catch {
      // ファイルでもない
    }

    // 3. どちらでもない（存在しない）場合は ENOENT エラーを投げる
    const err = new Error(
      `ENOENT: no such file or directory, stat '${targetPath}'`,
    );
    (err as unknown as { code: string }).code = 'ENOENT';
    throw err;
  };

  // 存在チェック用（boolean を返す）
  const existsImpl = async (path: string): Promise<boolean> => {
    try {
      await statImpl(path);
      return true;
    } catch {
      return false;
    }
  };

  const coreMethods: Record<string, unknown> = {
    readFile: (path: string, opts?: FileOptions) => {
      const target = cleanPath(path);
      if (typeof opts === 'string') {
        return fs.readFile(target, opts as LocalBufferEncoding);
      }
      if (opts && typeof opts === 'object' && opts.encoding) {
        return fs.readFile(target, opts.encoding as LocalBufferEncoding);
      }
      return fs.readFile(target);
    },
    writeFile: (
      path: string,
      data: string | Uint8Array,
      opts?: FileOptions,
    ) => {
      const target = cleanPath(path);
      if (typeof opts === 'string') {
        return fs.writeFile(target, data, opts as LocalBufferEncoding);
      }
      if (opts && typeof opts === 'object' && opts.encoding) {
        return fs.writeFile(target, data, opts.encoding as LocalBufferEncoding);
      }
      return fs.writeFile(target, data);
    },
    unlink: (path: string) => fs.rm(cleanPath(path)),
    mkdir: async (path: string) => {
      const target = cleanPath(path);
      if (target === '.') return;
      try {
        await fs.mkdir(target, { recursive: true });
      } catch {
        // すでに存在する場合は無視
      }
    },
    rmdir: (path: string) => fs.rm(cleanPath(path), { recursive: true }),
    readdir: (path: string) => fs.readdir(cleanPath(path)),
    stat: statImpl,
    lstat: statImpl,
    exists: existsImpl,
    readlink: async (path: string) => {
      const err = new Error(
        `EINVAL: invalid argument, readlink '${cleanPath(path)}'`,
      );
      (err as unknown as { code: string }).code = 'EINVAL';
      throw err;
    },
    symlink: async () => {},
    chmod: async () => {},
  };

  // Safe Proxy: 未定義プロパティは undefined を返し、機能検知（Feature Detection）を壊さない
  const createSafeProxy = (targetObj: Record<string, unknown>) => {
    return new Proxy(targetObj, {
      get(target, prop: string | symbol) {
        if (
          prop === 'then' ||
          prop === 'catch' ||
          prop === 'finally' ||
          typeof prop === 'symbol'
        ) {
          return undefined;
        }

        if (prop in target) {
          return target[prop];
        }

        return undefined;
      },
    });
  };

  const safePromises = createSafeProxy(coreMethods);

  return createSafeProxy({
    ...coreMethods,
    promises: safePromises,
  }) as unknown as Parameters<typeof git.init>[0]['fs'];
}

export async function isGitRepository(
  container: WebContainer,
): Promise<boolean> {
  try {
    await container.fs.readFile('.git/HEAD');
    return true;
  } catch (e) {
    if (e instanceof Error) {
      console.warn(e.stack);
    }
    return false;
  }
}

export async function initRepository(container: WebContainer): Promise<void> {
  await git.init({
    fs: getGitFs(container),
    dir: '.',
    defaultBranch: 'main',
  });
}

export async function getGitStatus(
  container: WebContainer,
): Promise<FileGitStatus[]> {
  try {
    const matrix = await git.statusMatrix({
      fs: getGitFs(container),
      dir: '.',
    });

    const STATUS_MAP: Record<string, GitStatusType> = {
      '021': 'UNTRACKED',
      '121': 'MODIFIED',
      '122': 'STAGED',
      '101': 'DELETED',
    };

    return matrix
      .map(([filepath, head, workdir, stage]) => {
        const key = `${head}${workdir}${stage}`;
        const status = STATUS_MAP[key];

        return status
          ? {
              filepath: `/${filepath}`,
              status,
            }
          : null;
      })
      .filter((item): item is FileGitStatus => item !== null);
  } catch (err) {
    console.error('[Git] Status fetch failed:', err);
    return [];
  }
}

export async function stageFile(
  container: WebContainer,
  filepath: string,
): Promise<void> {
  const relativePath = cleanPath(filepath);
  await git.add({
    fs: getGitFs(container),
    dir: '.',
    filepath: relativePath,
  });
}

export async function stageAll(
  container: WebContainer,
  statuses: FileGitStatus[],
): Promise<void> {
  for (const file of statuses) {
    await stageFile(container, file.filepath);
  }
}

export async function resetFile(
  container: WebContainer,
  filepath: string,
): Promise<void> {
  const relativePath = cleanPath(filepath);
  await git.checkout({
    fs: getGitFs(container),
    dir: '.',
    filepaths: [relativePath],
    force: true,
  });
}

export async function resetAll(container: WebContainer): Promise<void> {
  await git.checkout({
    fs: getGitFs(container),
    dir: '.',
    force: true,
  });
}

export async function commitChanges(
  container: WebContainer,
  message: string,
  author: GitAuthor = { name: 'Web IDE User', email: 'user@example.com' },
): Promise<string> {
  return await git.commit({
    fs: getGitFs(container),
    dir: '.',
    author,
    message,
  });
}

export async function getCommitLogs(
  container: WebContainer,
  depth = 15,
): Promise<CommitLog[]> {
  try {
    const commits = await git.log({
      fs: getGitFs(container),
      dir: '.',
      depth,
    });

    return commits.map((entry) => ({
      oid: entry.oid,
      message: entry.commit.message,
      author: {
        name: entry.commit.author.name,
        email: entry.commit.author.email,
      },
      timestamp: entry.commit.author.timestamp,
    }));
  } catch (err) {
    console.error('[Git] Failed to fetch commit logs:', err);
    return [];
  }
}

export async function fetchRepository(
  container: WebContainer,
  options: RemoteOptions,
): Promise<void> {
  await git.fetch({
    fs: getGitFs(container),
    http,
    dir: '.',
    url: options.url,
    corsProxy: options.corsProxy || 'https://cors.isomorphic-git.org',
    ref: options.ref || 'main',
    singleBranch: true,
  });
}

export async function pullRepository(
  container: WebContainer,
  options: RemoteOptions & { author?: GitAuthor },
): Promise<void> {
  await git.pull({
    fs: getGitFs(container),
    http,
    dir: '.',
    url: options.url,
    corsProxy: options.corsProxy || 'https://cors.isomorphic-git.org',
    ref: options.ref || 'main',
    singleBranch: true,
    author: options.author || {
      name: 'Web IDE User',
      email: 'user@example.com',
    },
  });
}

export async function pushRepository(
  container: WebContainer,
  options: RemoteOptions,
): Promise<void> {
  await git.push({
    fs: getGitFs(container),
    http,
    dir: '.',
    url: options.url,
    corsProxy: options.corsProxy || 'https://cors.isomorphic-git.org',
    ref: options.ref || 'main',
    onAuth: () => ({
      username: options.token || '',
    }),
  });
}
