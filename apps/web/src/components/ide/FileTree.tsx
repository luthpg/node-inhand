import type { WebContainer } from '@webcontainer/api';
import {
  ChevronDown,
  ChevronRight,
  Edit2,
  File as FileIcon,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileNode[];
}

interface FileTreeProps {
  container: WebContainer;
  onFileSelect: (path: string) => void;
}

// 無視するディレクトリ（パフォーマンス対策）
const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist']);

export function FileTree({ container, onFileSelect }: FileTreeProps) {
  const [treeData, setTreeData] = useState<FileNode[]>([]);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(
    new Set(['/']),
  );

  // 1. ツリーの再帰的読み込みロジック
  const readDirRecursive = useCallback(
    async (dirPath: string): Promise<FileNode[]> => {
      try {
        const entries = await container.fs.readdir(dirPath, {
          withFileTypes: true,
        });
        const nodes: FileNode[] = [];

        for (const entry of entries) {
          if (IGNORE_DIRS.has(entry.name)) continue;

          const fullPath =
            dirPath === '/' ? `/${entry.name}` : `${dirPath}/${entry.name}`;
          const isDirectory = entry.isDirectory();

          const node: FileNode = {
            name: entry.name,
            path: fullPath,
            isDirectory,
          };

          if (isDirectory && expandedPaths.has(fullPath)) {
            node.children = await readDirRecursive(fullPath);
          }
          nodes.push(node);
        }

        // フォルダを上に、ファイルを下にソート
        return nodes.sort((a, b) => {
          if (a.isDirectory === b.isDirectory)
            return a.name.localeCompare(b.name);
          return a.isDirectory ? -1 : 1;
        });
      } catch (error) {
        console.error(`Failed to read directory: ${dirPath}`, error);
        return [];
      }
    },
    [container, expandedPaths],
  );

  const refreshTree = useCallback(async () => {
    const newTree = await readDirRecursive('/');
    setTreeData(newTree);
  }, [readDirRecursive]);

  // 2. fs.watch による自動更新（デバウンス付き）
  useEffect(() => {
    refreshTree();

    let debounceTimer: ReturnType<typeof setTimeout>;
    let watcher: any;

    const setupWatcher = async () => {
      try {
        watcher = container.fs.watch(
          '/',
          { recursive: true },
          (event, filename) => {
            // 無視リストのファイル変更はトリガーしない
            if (
              filename &&
              Array.from(IGNORE_DIRS).some((dir) => filename.startsWith(dir))
            )
              return;

            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
              refreshTree();
            }, 300); // 300msのデバウンスで複数ファイルの一括更新をまとめる
          },
        );
      } catch (error) {
        console.error('Failed to setup fs.watch', error);
      }
    };

    setupWatcher();

    return () => {
      clearTimeout(debounceTimer);
      if (watcher) watcher.close();
    };
  }, [container, refreshTree]);

  // 3. ファイル/フォルダの操作系
  const handleToggleExpand = (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleCreateFile = async (
    dirPath: string,
    isDir: boolean,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    const name = window.prompt(
      `New ${isDir ? 'folder' : 'file'} name in ${dirPath}:`,
    );
    if (!name) return;

    const targetPath = dirPath === '/' ? `/${name}` : `${dirPath}/${name}`;
    try {
      if (isDir) {
        await container.fs.mkdir(targetPath);
      } else {
        await container.fs.writeFile(targetPath, '');
        onFileSelect(targetPath); // 作成したら即座に開く
      }
      setExpandedPaths((prev) => new Set(prev).add(dirPath)); // 親フォルダを展開
    } catch (error) {
      alert(`Failed to create: ${error}`);
    }
  };

  const handleDelete = async (path: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete ${path}?`)) return;
    try {
      await container.fs.rm(path, { recursive: true });
    } catch (error) {
      alert(`Failed to delete: ${error}`);
    }
  };

  const handleRename = async (
    oldPath: string,
    currentName: string,
    e: React.MouseEvent,
  ) => {
    e.stopPropagation();
    const newName = window.prompt('Enter new name:', currentName);
    if (!newName || newName === currentName) return;

    const parentDir = oldPath.substring(0, oldPath.lastIndexOf('/')) || '/';
    const newPath =
      parentDir === '/' ? `/${newName}` : `${parentDir}/${newName}`;
    try {
      await container.fs.rename(oldPath, newPath);
    } catch (error) {
      alert(`Failed to rename: ${error}`);
    }
  };

  // 再帰的レンダリング用コンポーネント
  const renderNode = (node: FileNode, depth: number = 0) => {
    const isExpanded = expandedPaths.has(node.path);
    const paddingLeft = `${depth * 12 + 8}px`;

    return (
      <div key={node.path}>
        <div
          className="group flex items-center justify-between py-1 hover:bg-accent/50 cursor-pointer text-sm text-muted-foreground hover:text-foreground"
          style={{ paddingLeft }}
          onClick={(e) => {
            if (node.isDirectory) handleToggleExpand(node.path, e);
            else onFileSelect(node.path);
          }}
        >
          <div className="flex items-center gap-1.5 overflow-hidden">
            {
              node.isDirectory ? (
                isExpanded ? (
                  <ChevronDown size={14} />
                ) : (
                  <ChevronRight size={14} />
                )
              ) : (
                <span className="w-[14px]" />
              ) /* alignment spacer */
            }

            {node.isDirectory ? (
              isExpanded ? (
                <FolderOpen size={14} className="text-blue-400" />
              ) : (
                <Folder size={14} className="text-blue-400" />
              )
            ) : (
              <FileIcon size={14} className="text-gray-400" />
            )}

            <span className="truncate select-none">{node.name}</span>
          </div>

          {/* ホバー時のみ表示されるアクションメニュー */}
          <div className="hidden group-hover:flex items-center gap-1 pr-2">
            {node.isDirectory && (
              <>
                <button
                  onClick={(e) => handleCreateFile(node.path, false, e)}
                  title="New File"
                  className="hover:text-blue-400"
                >
                  <FilePlus size={12} />
                </button>
                <button
                  onClick={(e) => handleCreateFile(node.path, true, e)}
                  title="New Folder"
                  className="hover:text-blue-400"
                >
                  <FolderPlus size={12} />
                </button>
              </>
            )}
            <button
              onClick={(e) => handleRename(node.path, node.name, e)}
              title="Rename"
              className="hover:text-yellow-400"
            >
              <Edit2 size={12} />
            </button>
            <button
              onClick={(e) => handleDelete(node.path, e)}
              title="Delete"
              className="hover:text-red-400"
            >
              <Trash2 size={12} />
            </button>
          </div>
        </div>

        {/* 子要素のレンダリング */}
        {node.isDirectory && isExpanded && node.children && (
          <div>
            {node.children.map((child) => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full w-full bg-background flex flex-col overflow-hidden border-r">
      <div className="p-2 border-b flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <span>Explorer</span>
        <div className="flex gap-2">
          <button
            onClick={(e) => handleCreateFile('/', false, e)}
            title="New File"
          >
            <FilePlus size={14} />
          </button>
          <button
            onClick={(e) => handleCreateFile('/', true, e)}
            title="New Folder"
          >
            <FolderPlus size={14} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto py-2">
        {treeData.map((node) => renderNode(node))}
      </div>
    </div>
  );
}
