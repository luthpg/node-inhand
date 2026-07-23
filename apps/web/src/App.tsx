import {
  Check,
  Cloud,
  CloudOff,
  FileCode,
  FolderSync,
  FolderTree,
  GitBranch,
  Loader2,
  Monitor,
  Play,
  SquareTerminal,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Editor } from '@/components/ide/Editor';
import { FileTree } from '@/components/ide/FileTree';
import { GitPanel } from '@/components/ide/GitPanel';
import { Preview } from '@/components/ide/Preview';
import { ProjectActionsModal } from '@/components/ide/ProjectActionsModal';
import { ProjectInitializer } from '@/components/ide/ProjectInitializer';
import { Terminal } from '@/components/ide/Terminal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAutoSync } from '@/hooks/useAutoSync';
import { deleteCloudProject } from '@/lib/cloud-sync';
import { clearVfs, deleteOpfsProject } from '@/lib/opfs';
import { getWebContainer } from '@/lib/webcontainer';
import { useIDEStore } from '@/store/useIDEStore';

export default function App() {
  const {
    container,
    status,
    errorMessage,
    openFiles,
    activeFilePath,
    isProjectLoaded,
    previewUrl,
    showPreview,
    currentProjectId,
    currentProjectName,
    setContainer,
    setStatus,
    openFile,
    closeFile,
    setActiveFile,
    setProjectLoaded,
    setPreviewUrl,
    setShowPreview,
    setCurrentProject,
    resetProject,
  } = useIDEStore();

  const [activeFileContent, setActiveFileContent] = useState<string | null>(
    null,
  );
  const [isLoadingContent, setIsLoadingContent] = useState<boolean>(false);
  const [isProjectModalOpen, setIsProjectModalOpen] = useState<boolean>(false);
  const [sidebarView, setSidebarView] = useState<'files' | 'git'>('files');
  const [mobileTab, setMobileTab] = useState<
    'sidebar' | 'editor' | 'preview' | 'terminal'
  >('editor');

  const { syncState } = useAutoSync(
    container,
    currentProjectId,
    currentProjectName,
  );

  const handleDiscardProject = async () => {
    if (container) {
      await clearVfs(container);
    }
    if (currentProjectId) {
      await deleteOpfsProject(currentProjectId);
      await deleteCloudProject(currentProjectId);
    }
    resetProject();
  };

  const handleSwitchProject = async () => {
    if (container) {
      await clearVfs(container);
    }
    resetProject();
  };

  // WebContainer ブート
  useEffect(() => {
    let mounted = true;
    async function boot() {
      try {
        setStatus('booting');
        const instance = await getWebContainer();
        if (!mounted) return;
        setContainer(instance);
      } catch (err) {
        if (!mounted) return;
        console.error(err instanceof Error ? err.stack : err);
        setStatus('error', (err as Error).message);
      }
    }
    boot();
    return () => {
      mounted = false;
    };
  }, [setContainer, setStatus]);

  // 開発サーバー起動イベントの監視
  useEffect(() => {
    if (!container) return;
    const unsubscribe = container.on('server-ready', (_port, url) => {
      setPreviewUrl(url);
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [container, setPreviewUrl]);

  // アクティブファイルの内容読み込み
  useEffect(() => {
    if (!container || !activeFilePath) {
      setActiveFileContent(null);
      return;
    }
    const currentContainer = container;
    const currentPath = activeFilePath;
    let isMounted = true;
    async function loadContent() {
      setIsLoadingContent(true);
      try {
        const content = await currentContainer.fs.readFile(
          currentPath,
          'utf-8',
        );
        if (isMounted) setActiveFileContent(content);
      } catch {
        if (isMounted) setActiveFileContent('');
      } finally {
        if (isMounted) setIsLoadingContent(false);
      }
    }
    loadContent();
    return () => {
      isMounted = false;
    };
  }, [container, activeFilePath]);

  if (status === 'booting') {
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-4 bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">
          WebContainer を起動中...
        </p>
      </div>
    );
  }

  if (status === 'error') {
    console.log(errorMessage);
    return (
      <div className="h-screen w-screen flex flex-col items-center justify-center gap-2 bg-background p-4 text-center">
        <p className="text-destructive font-semibold">エラーが発生しました</p>
        <p className="text-xs text-muted-foreground max-w-md font-mono bg-muted p-2 rounded">
          {errorMessage}
        </p>
      </div>
    );
  }

  if (status === 'ready' && !isProjectLoaded && container) {
    return (
      <ProjectInitializer
        container={container}
        onComplete={(projectId, projectName) => {
          setCurrentProject(projectId, projectName);
          setProjectLoaded(true);
          openFile('/package.json');
        }}
      />
    );
  }

  // 再利用可能なサイドバーコンポーネント（ファイルツリー / Git切り替え）
  const renderSidebar = () => (
    <div className="flex h-full w-full bg-muted/10 overflow-hidden">
      {/* ミニ・アクティビティバー */}
      <div className="w-10 border-r flex flex-col items-center py-2 gap-2 bg-muted/30 flex-none">
        <Button
          variant={sidebarView === 'files' ? 'secondary' : 'ghost'}
          size="icon"
          className="h-8 w-8"
          title="ファイルエクスプローラー"
          onClick={() => setSidebarView('files')}
        >
          <FolderTree className="h-4 w-4" />
        </Button>
        <Button
          variant={sidebarView === 'git' ? 'secondary' : 'ghost'}
          size="icon"
          className="h-8 w-8"
          title="Git ソース管理"
          onClick={() => setSidebarView('git')}
        >
          <GitBranch className="h-4 w-4" />
        </Button>
      </div>

      {/* サイドバーメインコンテンツ */}
      <div className="flex-1 overflow-hidden min-w-0 min-h-0 h-full">
        {sidebarView === 'files'
          ? container && (
              <FileTree container={container} onFileSelect={openFile} />
            )
          : container && <GitPanel container={container} />}
      </div>
    </div>
  );

  // 再利用可能なエディタ領域コンポーネント
  const renderEditorArea = () => (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full bg-background overflow-hidden">
      {/* タブバー */}
      <div className="flex items-center justify-between bg-muted/30 border-b h-9 min-h-[36px] flex-none pr-2">
        <div className="flex items-center overflow-x-auto h-full">
          {openFiles.map((filePath) => {
            const fileName = filePath.split('/').pop() || filePath;
            const isActive = filePath === activeFilePath;
            return (
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                key={filePath}
                onClick={() => {
                  setActiveFile(filePath);
                  // モバイル時はファイル選択でエディタタブへ自動復帰
                  setMobileTab('editor');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    setActiveFile(filePath);
                    setMobileTab('editor');
                  }
                }}
                className={`flex items-center gap-2 px-3 py-1.5 border-r text-xs cursor-pointer select-none h-full transition-colors ${
                  isActive
                    ? 'bg-background text-foreground border-b-2 border-b-primary font-medium'
                    : 'text-muted-foreground hover:bg-muted/50'
                }`}
              >
                <FileCode className="h-3.5 w-3.5" />
                <span className="truncate max-w-[120px]">{fileName}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-4 w-4 p-0 hover:bg-accent"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeFile(filePath);
                  }}
                >
                  <X className="h-3 w-3" />
                </Button>
              </button>
            );
          })}
        </div>

        {/* プレビュー再表示ボタン */}
        {previewUrl && !showPreview && (
          <Button
            size="sm"
            variant="outline"
            className="h-6 text-xs gap-1 flex-none"
            onClick={() => {
              setShowPreview(true);
              setMobileTab('preview');
            }}
          >
            <Play className="h-3 w-3 fill-current" /> Preview
          </Button>
        )}
      </div>

      {/* エディタ本文 */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        {container &&
        activeFilePath &&
        activeFileContent !== null &&
        !isLoadingContent ? (
          <Editor
            key={activeFilePath}
            container={container}
            filePath={activeFilePath}
            initialContent={activeFileContent}
          />
        ) : (
          <div className="h-full w-full flex items-center justify-center text-muted-foreground text-sm">
            {openFiles.length === 0
              ? 'ファイルを選択して表示'
              : '読み込み中...'}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-dvh w-screen flex flex-col bg-background text-foreground overflow-hidden">
      {/* ナビゲーションバー */}
      <header className="h-10 border-b flex items-center justify-between px-3 md:px-4 bg-muted/40 flex-none">
        <div className="flex items-center gap-2 md:gap-3 font-bold text-xs md:text-sm">
          <span className="hidden sm:inline">Browser Web IDE</span>
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1.5 font-normal px-2"
            onClick={() => setIsProjectModalOpen(true)}
          >
            <FolderSync className="h-3.5 w-3.5 text-primary" />
            <span className="truncate max-w-[100px] sm:max-w-none">
              {currentProjectName || 'プロジェクト'}
            </span>
          </Button>
        </div>

        {/* 同期ステータスインジケーター */}
        <div className="flex items-center gap-2">
          {syncState === 'saving' && (
            <Badge
              variant="outline"
              className="text-yellow-500 border-yellow-500/30 flex gap-1 text-[10px] sm:text-xs"
            >
              <Loader2 className="h-3 w-3 animate-spin" /> Saving...
            </Badge>
          )}
          {syncState === 'saved' && (
            <Badge
              variant="outline"
              className="text-green-500 border-green-500/30 flex gap-1 text-[10px] sm:text-xs"
            >
              <Check className="h-3 w-3" /> Synced
            </Badge>
          )}
          {syncState === 'error' && (
            <Badge
              variant="destructive"
              className="flex gap-1 text-[10px] sm:text-xs"
            >
              <CloudOff className="h-3 w-3" /> Sync Error
            </Badge>
          )}
          {syncState === 'idle' && (
            <Badge
              variant="secondary"
              className="flex gap-1 text-muted-foreground text-[10px] sm:text-xs"
            >
              <Cloud className="h-3 w-3" /> Ready
            </Badge>
          )}
        </div>
      </header>

      {/* ========================================================= */}
      {/* 1. デスクトップ用レイアウト（画面幅 md 以上で表示）        */}
      {/* ========================================================= */}
      <div className="hidden md:flex flex-1 flex-col min-h-0 overflow-hidden">
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* 左サイドバー (FileTree / GitPanel) */}
          <div className="w-64 flex-none border-r overflow-hidden h-full">
            {renderSidebar()}
          </div>

          {/* 中央エディタ */}
          {renderEditorArea()}

          {/* 右側プレビュー */}
          {showPreview && (
            <div className="w-[45%] flex-none border-l overflow-hidden h-full">
              <Preview />
            </div>
          )}
        </div>

        {/* ターミナルペイン */}
        <div className="h-60 border-t flex-none overflow-hidden">
          {container && <Terminal container={container} />}
        </div>
      </div>

      {/* ========================================================= */}
      {/* 2. モバイル用レイアウト（画面幅 md 未満で表示）            */}
      {/* ========================================================= */}
      <div className="flex md:hidden flex-1 flex-col min-h-0 overflow-hidden relative">
        <div className="flex-1 min-h-0 overflow-hidden relative">
          <div
            className={`h-full w-full ${mobileTab === 'sidebar' ? 'block' : 'hidden'}`}
          >
            {renderSidebar()}
          </div>

          <div
            className={`h-full w-full ${mobileTab === 'editor' ? 'block' : 'hidden'}`}
          >
            {renderEditorArea()}
          </div>

          <div
            className={`h-full w-full ${mobileTab === 'preview' ? 'block' : 'hidden'}`}
          >
            <Preview />
          </div>

          <div
            className={`h-full w-full ${mobileTab === 'terminal' ? 'block' : 'hidden'}`}
          >
            {container && <Terminal container={container} />}
          </div>
        </div>

        {/* モバイル用 ボトムナビゲーションバー */}
        <div className="h-12 border-t bg-muted/40 flex items-center justify-around px-2 flex-none">
          <Button
            variant={mobileTab === 'sidebar' ? 'secondary' : 'ghost'}
            size="sm"
            className="flex-1 flex-col h-10 gap-0.5 text-[10px]"
            onClick={() => setMobileTab('sidebar')}
          >
            <FolderTree className="h-4 w-4" />
            ファイル/Git
          </Button>

          <Button
            variant={mobileTab === 'editor' ? 'secondary' : 'ghost'}
            size="sm"
            className="flex-1 flex-col h-10 gap-0.5 text-[10px]"
            onClick={() => setMobileTab('editor')}
          >
            <FileCode className="h-4 w-4" />
            コード
          </Button>

          <Button
            variant={mobileTab === 'preview' ? 'secondary' : 'ghost'}
            size="sm"
            className="flex-1 flex-col h-10 gap-0.5 text-[10px]"
            onClick={() => {
              setShowPreview(true);
              setMobileTab('preview');
            }}
          >
            <Monitor className="h-4 w-4" />
            プレビュー
          </Button>

          <Button
            variant={mobileTab === 'terminal' ? 'secondary' : 'ghost'}
            size="sm"
            className="flex-1 flex-col h-10 gap-0.5 text-[10px]"
            onClick={() => setMobileTab('terminal')}
          >
            <SquareTerminal className="h-4 w-4" />
            ターミナル
          </Button>
        </div>
      </div>

      {/* プロジェクト破棄・切り替え確認モーダル */}
      <ProjectActionsModal
        isOpen={isProjectModalOpen}
        onClose={() => setIsProjectModalOpen(false)}
        onDiscard={handleDiscardProject}
        onSwitch={handleSwitchProject}
      />
    </div>
  );
}
