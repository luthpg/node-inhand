import type { IFSWatcher, WebContainer } from '@webcontainer/api';
import {
  ChevronDown,
  ChevronRight,
  File,
  FilePlus,
  Folder,
  FolderPlus,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';

interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileNode[];
}

interface FileTreeProps {
  container: WebContainer;
  onFileSelect: (filePath: string) => void;
}

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', '.next']);

export function FileTree({ container, onFileSelect }: FileTreeProps) {
  const [tree, setTree] = useState<FileNode[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const buildTree = useCallback(
    async (dirPath = '/'): Promise<FileNode[]> => {
      try {
        const entries = await container.fs.readdir(dirPath, {
          withFileTypes: true,
        });
        const nodes: FileNode[] = [];

        for (const entry of entries) {
          if (IGNORE_DIRS.has(entry.name)) continue;

          const fullPath =
            dirPath === '/' ? `/${entry.name}` : `${dirPath}/${entry.name}`;

          if (entry.isDirectory()) {
            nodes.push({
              name: entry.name,
              path: fullPath,
              isDirectory: true,
              children: await buildTree(fullPath),
            });
          } else {
            nodes.push({
              name: entry.name,
              path: fullPath,
              isDirectory: false,
            });
          }
        }

        return nodes.sort((a, b) => {
          if (a.isDirectory === b.isDirectory)
            return a.name.localeCompare(b.name);
          return a.isDirectory ? -1 : 1;
        });
      } catch (err) {
        console.error('Failed to read directory:', err);
        return [];
      }
    },
    [container],
  );

  const refreshTree = useCallback(async () => {
    const newTree = await buildTree();
    setTree(newTree);
  }, [buildTree]);

  useEffect(() => {
    refreshTree();

    let watcher: IFSWatcher;
    try {
      watcher = container.fs.watch(
        '/',
        { recursive: true },
        (_event, filename) => {
          if (filename) {
            const filenameStr =
              typeof filename === 'string'
                ? filename
                : new TextDecoder().decode(filename);
            if (
              Array.from(IGNORE_DIRS).some((dir) => filenameStr.startsWith(dir))
            )
              return;
          }
          refreshTree();
        },
      );
    } catch (e) {
      console.error('fs.watch failed:', e);
    }

    return () => {
      if (watcher) watcher.close();
    };
  }, [container, refreshTree]);

  const toggleExpand = (path: string) => {
    setExpanded((prev) => ({ ...prev, [path]: !prev[path] }));
  };

  const handleCreateFile = async () => {
    const fileName = prompt('作成するファイル名を入力してください:');
    if (!fileName) return;
    try {
      await container.fs.writeFile(`/${fileName}`, '');
      await refreshTree();
      onFileSelect(`/${fileName}`);
    } catch (err) {
      alert(`ファイルの作成に失敗しました: ${err}`);
    }
  };

  const handleCreateFolder = async () => {
    const folderName = prompt('作成するフォルダ名を入力してください:');
    if (!folderName) return;
    try {
      await container.fs.mkdir(`/${folderName}`);
      await refreshTree();
    } catch (err) {
      alert(`フォルダの作成に失敗しました: ${err}`);
    }
  };

  const renderNode = (node: FileNode, level = 0) => {
    const isExpanded = expanded[node.path];

    return (
      <div key={node.path} className="select-none text-xs">
        <button
          type="button"
          className={`flex items-center gap-1 py-1 px-2 hover:bg-accent/50 cursor-pointer rounded ${
            level > 0 ? `ml-${level * 2}` : ''
          }`}
          onClick={() => {
            if (node.isDirectory) {
              toggleExpand(node.path);
            } else {
              onFileSelect(node.path);
            }
          }}
        >
          {node.isDirectory ? (
            <>
              {isExpanded ? (
                <ChevronDown size={14} />
              ) : (
                <ChevronRight size={14} />
              )}
              <Folder size={14} className="text-blue-400" />
            </>
          ) : (
            <>
              <span className="w-3.5" />
              <File size={14} className="text-muted-foreground" />
            </>
          )}
          <span className="truncate">{node.name}</span>
        </button>

        {node.isDirectory && isExpanded && node.children && (
          <div>
            {node.children.map((child) => renderNode(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="h-full w-full bg-muted/10 border-r flex flex-col">
      <div className="p-2 border-b flex items-center justify-between text-xs font-semibold text-muted-foreground">
        <span>FILES</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCreateFile}
            title="新規ファイル"
            className="p-1 hover:bg-accent rounded"
          >
            <FilePlus size={14} />
          </button>
          <button
            type="button"
            onClick={handleCreateFolder}
            title="新規フォルダ"
            className="p-1 hover:bg-accent rounded"
          >
            <FolderPlus size={14} />
          </button>
          <button
            type="button"
            onClick={refreshTree}
            title="更新"
            className="p-1 hover:bg-accent rounded"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>
      <ScrollArea className="flex-1 p-2">
        {tree.map((node) => renderNode(node))}
      </ScrollArea>
    </div>
  );
}
