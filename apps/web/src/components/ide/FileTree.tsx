import { useEffect, useState, useCallback, useRef } from 'react';
import type { WebContainer, DirectoryEntry } from '@webcontainer/api';
import {
  ChevronRight,
  ChevronDown,
  FileText,
  Folder,
  FolderOpen,
  RefreshCw,
  FileCode,
} from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// 無視するディレクトリ/ファイル一覧 (パフォーマンス対策)
const IGNORE_PATTERNS = new Set([
  'node_modules',
  '.git',
  '.DS_Store',
  'dist',
  'build',
  '.next',
]);

interface FileNode {
  name: string;
  path: string;
  isDirectory: boolean;
}

interface FileTreeProps {
  container: WebContainer;
  onFileSelect: (filepath: string) => void;
  activeFile?: string | null;
}

export function FileTree({
  container,
  onFileSelect,
  activeFile,
}: FileTreeProps) {
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // ツリー全体の手動/自動再読み込みトリガー
  const refreshTree = useCallback(() => {
    setRefreshTrigger((prev) => prev + 1);
  }, []);

  // WebContainer VFS の変更監視 (Bash コンテナでのファイル操作と連動)
  useEffect(() => {
    let watcher: any = null;

    try {
      // ルートディレクトリ配下の変更を再帰的に監視
      watcher = container.fs.watch(
        '/',
        { recursive: true },
        (_event, _filename) => {
          // bash コマンド(npm install 等)で大量のファイル変更イベントが連続発生するため Debounce
          if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

          debounceTimerRef.current = setTimeout(() => {
            refreshTree();
          }, 300); // 300ms 以内の連続変更を1回にまとめる
        },
      );
    } catch (err) {
      console.warn(
        'FS Watch is not fully supported or failed to initialize:',
        err,
      );
    }

    return () => {
      if (watcher) watcher.close();
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [container, refreshTree]);

  return (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground select-none">
      {/* ツールバー */}
      <div className="flex items-center justify-between px-3 py-2 border-b text-xs font-medium text-muted-foreground">
        <span>PROJECT EXPLORER</span>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={refreshTree}
          title="Refresh Explorer"
          className="h-6 w-6"
        >
          <RefreshCw className="size-3.5" />
        </Button>
      </div>

      {/* ディレクトリツリー表示領域 */}
      <ScrollArea className="flex-1 p-1">
        <DirectoryNode
          container={container}
          dirPath=""
          level={0}
          onFileSelect={onFileSelect}
          activeFile={activeFile}
          refreshTrigger={refreshTrigger}
        />
      </ScrollArea>
    </div>
  );
}

// ----------------------------------------------------------------------
// ディレクトリ階層ごとの再帰コンポーネント
// ----------------------------------------------------------------------

interface DirectoryNodeProps {
  container: WebContainer;
  dirPath: string; // 例: "", "src", "src/components"
  level: number;
  onFileSelect: (filepath: string) => void;
  activeFile?: string | null;
  refreshTrigger: number;
}

function DirectoryNode({
  container,
  dirPath,
  level,
  onFileSelect,
  activeFile,
  refreshTrigger,
}: DirectoryNodeProps) {
  const [entries, setEntries] = useState<FileNode[]>([]);
  const [isOpen, setIsOpen] = useState(level === 0); // ルート階層は初期展開
  const [isLoading, setIsLoading] = useState(false);

  // 指定ディレクトリのファイル一覧を取得
  const fetchDirectory = useCallback(async () => {
    setIsLoading(true);
    try {
      const readPath = dirPath === '' ? '.' : dirPath;
      // withFileTypes: true で DirectoryEntry[] を取得
      const rawEntries = (await container.fs.readdir(readPath, {
        withFileTypes: true,
      })) as DirectoryEntry[];

      const formatted: FileNode[] = rawEntries
        .filter((entry) => !IGNORE_PATTERNS.has(entry.name))
        .map((entry) => ({
          name: entry.name,
          path: dirPath ? `${dirPath}/${entry.name}` : entry.name,
          isDirectory: entry.isDirectory(),
        }))
        // ディレクトリ優先、その後アルファベット順でソート
        .sort((a, b) => {
          if (a.isDirectory === b.isDirectory) {
            return a.name.localeCompare(b.name);
          }
          return a.isDirectory ? -1 : 1;
        });

      setEntries(formatted);
    } catch (err) {
      console.error(`Failed to read directory: /${dirPath}`, err);
    } finally {
      setIsLoading(false);
    }
  }, [container, dirPath]);

  // フォルダ展開時、または親の refreshTrigger 変更時に再読み込み
  useEffect(() => {
    if (isOpen || level === 0) {
      fetchDirectory();
    }
  }, [isOpen, refreshTrigger, fetchDirectory, level]);

  // ルートディレクトリ自体の親ヘッダーは描画せず、子要素のみ描画
  if (level === 0) {
    return (
      <div className="space-y-0.5">
        {entries.map((node) => (
          <TreeNodeItem
            key={node.path}
            node={node}
            container={container}
            level={level}
            onFileSelect={onFileSelect}
            activeFile={activeFile}
            refreshTrigger={refreshTrigger}
          />
        ))}
      </div>
    );
  }

  return null;
}

// ----------------------------------------------------------------------
// 個別のノード (ファイル または フォルダ) コンポーネント
// ----------------------------------------------------------------------

interface TreeNodeItemProps {
  node: FileNode;
  container: WebContainer;
  level: number;
  onFileSelect: (filepath: string) => void;
  activeFile?: string | null;
  refreshTrigger: number;
}

function TreeNodeItem({
  node,
  container,
  level,
  onFileSelect,
  activeFile,
  refreshTrigger,
}: TreeNodeItemProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [children, setChildren] = useState<FileNode[]>([]);
  const isSelected = activeFile === node.path;

  // フォルダ内の子要素を読み込み
  const fetchChildren = useCallback(async () => {
    try {
      const rawEntries = (await container.fs.readdir(node.path, {
        withFileTypes: true,
      })) as DirectoryEntry[];
      const formatted: FileNode[] = rawEntries
        .filter((entry) => !IGNORE_PATTERNS.has(entry.name))
        .map((entry) => ({
          name: entry.name,
          path: `${node.path}/${entry.name}`,
          isDirectory: entry.isDirectory(),
        }))
        .sort((a, b) => {
          if (a.isDirectory === b.isDirectory)
            return a.name.localeCompare(b.name);
          return a.isDirectory ? -1 : 1;
        });

      setChildren(formatted);
    } catch (err) {
      console.error(`Failed to read folder: ${node.path}`, err);
    }
  }, [container, node.path]);

  useEffect(() => {
    if (node.isDirectory && isOpen) {
      fetchChildren();
    }
  }, [isOpen, refreshTrigger, fetchChildren, node.isDirectory]);

  // アイコン判定 helper
  const getFileIcon = (filename: string) => {
    if (
      filename.endsWith('.ts') ||
      filename.endsWith('.tsx') ||
      filename.endsWith('.js') ||
      filename.endsWith('.jsx')
    ) {
      return <FileCode className="size-4 shrink-0 text-blue-400" />;
    }
    if (filename.endsWith('.json')) {
      return <FileText className="size-4 shrink-0 text-yellow-400" />;
    }
    return <FileText className="size-4 shrink-0 text-muted-foreground" />;
  };

  const handleClick = () => {
    if (node.isDirectory) {
      setIsOpen((prev) => !prev);
    } else {
      onFileSelect(node.path);
    }
  };

  // インデントの余白計算 (モバイルのタップ精度を考慮し最低高さを 32px に設定)
  const paddingLeft = `${level * 12 + 8}px`;

  return (
    <div>
      <div
        onClick={handleClick}
        style={{ paddingLeft }}
        className={cn(
          'flex items-center gap-1.5 h-8 px-2 text-sm rounded-sm cursor-pointer transition-colors hover:bg-accent/50',
          isSelected && 'bg-accent text-accent-foreground font-medium',
        )}
      >
        {/* フォルダ矢印 */}
        {node.isDirectory ? (
          <span className="size-4 flex items-center justify-center shrink-0 text-muted-foreground">
            {isOpen ? (
              <ChevronDown className="size-3.5" />
            ) : (
              <ChevronRight className="size-3.5" />
            )}
          </span>
        ) : (
          <span className="w-3.5 shrink-0" />
        )}

        {/* アイコン */}
        {node.isDirectory ? (
          isOpen ? (
            <FolderOpen className="size-4 shrink-0 text-amber-500" />
          ) : (
            <Folder className="size-4 shrink-0 text-amber-500" />
          )
        ) : (
          getFileIcon(node.name)
        )}

        {/* ファイル/フォルダ名 */}
        <span className="truncate font-mono text-xs">{node.name}</span>
      </div>

      {/* フォルダが開いている場合、子ノードを再帰レンダリング */}
      {node.isDirectory && isOpen && (
        <div className="space-y-0.5">
          {children.map((childNode) => (
            <TreeNodeItem
              key={childNode.path}
              node={childNode}
              container={container}
              level={level + 1}
              onFileSelect={onFileSelect}
              activeFile={activeFile}
              refreshTrigger={refreshTrigger}
            />
          ))}
        </div>
      )}
    </div>
  );
}
