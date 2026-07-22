import {
  Check,
  Cloud,
  CloudOff,
  FileCode,
  FolderSync,
  Loader2,
  Play,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Editor } from '@/components/ide/Editor';
import { FileTree } from '@/components/ide/FileTree';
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

  return (
    <div className="h-screen w-screen flex flex-col bg-background text-foreground overflow-hidden">
      {/* ナビゲーションバー */}
      <header className="h-10 border-b flex items-center justify-between px-4 bg-muted/40 flex-shrink-0">
        <div className="flex items-center gap-3 font-bold text-sm">
          <span>Browser Web IDE</span>
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1.5 font-normal"
            onClick={() => setIsProjectModalOpen(true)}
          >
            <FolderSync className="h-3.5 w-3.5 text-primary" />
            {currentProjectName || 'プロジェクト'}
          </Button>
        </div>

        {/* 同期ステータスインジケーター */}
        <div className="flex items-center gap-2">
          {syncState === 'saving' && (
            <Badge
              variant="outline"
              className="text-yellow-500 border-yellow-500/30 flex gap-1"
            >
              <Loader2 className="h-3 w-3 animate-spin" /> Saving...
            </Badge>
          )}
          {syncState === 'saved' && (
            <Badge
              variant="outline"
              className="text-green-500 border-green-500/30 flex gap-1"
            >
              <Check className="h-3 w-3" /> Synced
            </Badge>
          )}
          {syncState === 'error' && (
            <Badge variant="destructive" className="flex gap-1">
              <CloudOff className="h-3 w-3" /> Sync Error
            </Badge>
          )}
          {syncState === 'idle' && (
            <Badge
              variant="secondary"
              className="flex gap-1 text-muted-foreground"
            >
              <Cloud className="h-3 w-3" /> Ready
            </Badge>
          )}
        </div>
      </header>

      {/* ワークスペース */}
      <div className="flex-1 flex overflow-hidden">
        {/* サイドバー */}
        <div className="w-64 flex-shrink-0">
          {container && (
            <FileTree container={container} onFileSelect={openFile} />
          )}
        </div>

        {/* 中央エディタ */}
        <div className="flex-1 flex flex-col min-w-0 bg-background">
          {/* タブバー */}
          <div className="flex items-center justify-between bg-muted/30 border-b h-9 min-h-[36px] pr-2">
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
                    onClick={() => setActiveFile(filePath)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        setActiveFile(filePath);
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
                className="h-6 text-xs gap-1"
                onClick={() => setShowPreview(true)}
              >
                <Play className="h-3 w-3 fill-current" /> Preview
              </Button>
            )}
          </div>

          {/* エディタ本文 */}
          <div className="flex-1 relative overflow-hidden">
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

        {/* 右側プレビュー */}
        {showPreview && (
          <div className="w-[45%] flex-shrink-0">
            <Preview />
          </div>
        )}
      </div>

      {/* ターミナルペイン */}
      <div className="h-60 border-t flex-shrink-0">
        {container && <Terminal container={container} />}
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
