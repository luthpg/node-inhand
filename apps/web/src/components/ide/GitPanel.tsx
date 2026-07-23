import type { WebContainer } from '@webcontainer/api';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCheck,
  CloudDownload,
  FolderPlus,
  GitCommit,
  Globe,
  History,
  ListTodo,
  Plus,
  RotateCcw,
  RotateCw,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  type CommitLog,
  commitChanges,
  type FileGitStatus,
  fetchRepository,
  getCommitLogs,
  getGitStatus,
  initRepository,
  isGitRepository,
  pullRepository,
  pushRepository,
  resetAll,
  resetFile,
  stageAll,
  stageFile,
} from '@/lib/git';

interface GitPanelProps {
  container: WebContainer;
}

type ActiveTab = 'changes' | 'history' | 'remote';

export function GitPanel({ container }: GitPanelProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>('changes');
  const [fileStatuses, setFileStatuses] = useState<FileGitStatus[]>([]);
  const [commitLogs, setCommitLogs] = useState<CommitLog[]>([]);
  const [commitMessage, setCommitMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isInitialized, setIsInitialized] = useState(true);

  const [remoteUrl, setRemoteUrl] = useState('');
  const [remoteToken, setRemoteToken] = useState('');

  const refreshStatus = useCallback(async () => {
    setIsLoading(true);
    try {
      const initialized = await isGitRepository(container);
      setIsInitialized(initialized);

      if (initialized) {
        const statuses = await getGitStatus(container);
        setFileStatuses(statuses);

        if (activeTab === 'history') {
          const logs = await getCommitLogs(container);
          setCommitLogs(logs);
        }
      }
    } catch {
      setIsInitialized(false);
    } finally {
      setIsLoading(false);
    }
  }, [container, activeTab]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshStatusは関数
  useEffect(() => {
    refreshStatus();
  }, []);

  const handleInit = async () => {
    setIsLoading(true);
    try {
      await initRepository(container);
      setIsInitialized(true);
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Git init failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStageSingle = async (filepath: string) => {
    setIsLoading(true);
    try {
      await stageFile(container, filepath);
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Stage failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStageAll = async () => {
    if (fileStatuses.length === 0) return;
    setIsLoading(true);
    try {
      await stageAll(container, fileStatuses);
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Stage all failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetSingle = async (filepath: string) => {
    setIsLoading(true);
    try {
      await resetFile(container, filepath);
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Reset file failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetAll = async () => {
    if (fileStatuses.length === 0) return;
    setIsLoading(true);
    try {
      await resetAll(container);
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Reset all failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCommit = async () => {
    if (!commitMessage.trim()) return;
    setIsLoading(true);
    try {
      await stageAll(container, fileStatuses);
      await commitChanges(container, commitMessage);
      setCommitMessage('');
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Commit failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFetch = async () => {
    if (!remoteUrl) return;
    setIsLoading(true);
    try {
      await fetchRepository(container, { url: remoteUrl, token: remoteToken });
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Fetch failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePull = async () => {
    if (!remoteUrl) return;
    setIsLoading(true);
    try {
      await pullRepository(container, { url: remoteUrl, token: remoteToken });
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Pull failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePush = async () => {
    if (!remoteUrl) return;
    setIsLoading(true);
    try {
      await pushRepository(container, { url: remoteUrl, token: remoteToken });
      await refreshStatus();
    } catch (err) {
      window.alert(`${(err as Error).message} ${(err as Error).stack}`);
      console.error('Push failed:', err);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isInitialized) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-background p-4 text-center">
        <FolderPlus className="h-10 w-10 text-muted-foreground mb-3" />
        <p className="text-xs text-muted-foreground mb-3">
          Gitリポジトリが初期化されていません
        </p>
        <Button
          size="sm"
          className="gap-1.5 text-xs"
          onClick={handleInit}
          disabled={isLoading}
        >
          <FolderPlus className="h-4 w-4" /> git init 実行
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-background border-r p-3 text-xs">
      {/* メインツールバー */}
      <div className="flex items-center justify-between mb-2 pb-2 border-b">
        <span className="font-bold text-muted-foreground uppercase tracking-wider">
          ソース管理
        </span>
        <div className="flex items-center gap-1">
          {/* git init ボタン */}
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            title="リポジトリの初期化 (git init)"
            onClick={handleInit}
            disabled={isLoading}
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </Button>

          {activeTab === 'changes' && (
            <>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                title="全追加 (git add .)"
                onClick={handleStageAll}
                disabled={isLoading || fileStatuses.length === 0}
              >
                <CheckCheck className="h-3.5 w-3.5 text-green-500" />
              </Button>

              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                title="全変更の破棄 (git reset --hard)"
                onClick={handleResetAll}
                disabled={isLoading || fileStatuses.length === 0}
              >
                <RotateCcw className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </>
          )}

          <Button
            variant={activeTab === 'changes' ? 'secondary' : 'ghost'}
            size="icon"
            className="h-6 w-6"
            title="変更一覧"
            onClick={() => setActiveTab('changes')}
          >
            <ListTodo className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant={activeTab === 'remote' ? 'secondary' : 'ghost'}
            size="icon"
            className="h-6 w-6"
            title="リモート操作 (Fetch/Pull/Push)"
            onClick={() => setActiveTab('remote')}
          >
            <Globe className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant={activeTab === 'history' ? 'secondary' : 'ghost'}
            size="icon"
            className="h-6 w-6"
            title="コミット履歴 (git log)"
            onClick={async () => {
              setActiveTab('history');
              const logs = await getCommitLogs(container);
              setCommitLogs(logs);
            }}
          >
            <History className="h-3.5 w-3.5" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            title="更新"
            onClick={refreshStatus}
            disabled={isLoading}
          >
            <RotateCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
          </Button>
        </div>
      </div>

      {/* 1. 変更ビュー */}
      {activeTab === 'changes' && (
        <>
          <div className="space-y-2 mb-4">
            <textarea
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="コミットメッセージを入力..."
              className="w-full h-16 p-2 rounded bg-muted/50 border text-xs resize-none focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <Button
              size="sm"
              className="w-full h-7 text-xs gap-1.5"
              onClick={handleCommit}
              disabled={isLoading || !commitMessage.trim()}
            >
              <GitCommit className="h-3.5 w-3.5" /> コミット (git commit)
            </Button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            <div className="flex items-center justify-between text-muted-foreground font-semibold mb-1">
              <span>変更ファイル ({fileStatuses.length})</span>
            </div>
            {fileStatuses.length === 0 ? (
              <div className="text-muted-foreground italic py-2">
                変更されたファイルはありません
              </div>
            ) : (
              fileStatuses.map((file) => (
                <div
                  key={file.filepath}
                  className="group flex items-center justify-between py-1 px-1.5 rounded hover:bg-muted/50 font-mono text-[11px]"
                >
                  <span className="truncate flex-1">{file.filepath}</span>
                  <div className="flex items-center gap-1">
                    <span
                      className={`text-[10px] font-bold ${
                        file.status === 'MODIFIED'
                          ? 'text-yellow-500'
                          : file.status === 'UNTRACKED'
                            ? 'text-green-500'
                            : 'text-muted-foreground'
                      }`}
                    >
                      {file.status[0]}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity"
                      title="このファイルをステージ (git add)"
                      onClick={() => handleStageSingle(file.filepath)}
                      disabled={isLoading}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity text-destructive"
                      title="このファイルの変更を破棄 (git checkout)"
                      onClick={() => handleResetSingle(file.filepath)}
                      disabled={isLoading}
                    >
                      <Undo2 className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* 2. リモート操作ビュー */}
      {activeTab === 'remote' && (
        <div className="space-y-3">
          <div className="space-y-2">
            <label
              htmlFor="remote-url"
              className="text-[11px] font-semibold text-muted-foreground block"
            >
              Remote Repository URL
            </label>
            <input
              id="remote-url"
              type="text"
              value={remoteUrl}
              onChange={(e) => setRemoteUrl(e.target.value)}
              placeholder="https://github.com/owner/repo.git"
              className="w-full p-1.5 rounded bg-muted/50 border text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="remote-token"
              className="text-[11px] font-semibold text-muted-foreground block"
            >
              Personal Access Token
            </label>
            <input
              id="remote-token"
              type="password"
              value={remoteToken}
              onChange={(e) => setRemoteToken(e.target.value)}
              placeholder="ghp_xxxxxxxxxxxx"
              className="w-full p-1.5 rounded bg-muted/50 border text-xs focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <div className="grid grid-cols-3 gap-1 pt-2">
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-[11px] gap-1 px-1"
              title="git fetch"
              onClick={handleFetch}
              disabled={isLoading || !remoteUrl}
            >
              <CloudDownload className="h-3.5 w-3.5" /> Fetch
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-[11px] gap-1 px-1"
              title="git pull"
              onClick={handlePull}
              disabled={isLoading || !remoteUrl}
            >
              <ArrowDownToLine className="h-3.5 w-3.5" /> Pull
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 text-[11px] gap-1 px-1"
              title="git push"
              onClick={handlePush}
              disabled={isLoading || !remoteUrl}
            >
              <ArrowUpFromLine className="h-3.5 w-3.5" /> Push
            </Button>
          </div>
        </div>
      )}

      {/* 3. 履歴ビュー */}
      {activeTab === 'history' && (
        <div className="flex-1 overflow-y-auto space-y-2">
          <div className="text-muted-foreground font-semibold mb-1">
            コミット履歴 ({commitLogs.length})
          </div>
          {commitLogs.length === 0 ? (
            <div className="text-muted-foreground italic py-2">
              コミット履歴がありません
            </div>
          ) : (
            commitLogs.map((log) => (
              <div
                key={log.oid}
                className="p-2 rounded border bg-muted/20 space-y-1"
              >
                <div className="font-semibold text-[11px] truncate">
                  {log.message}
                </div>
                <div className="flex items-center justify-between text-[10px] text-muted-foreground font-mono">
                  <span>{log.author.name}</span>
                  <span>{log.oid.substring(0, 7)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
