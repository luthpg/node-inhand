import { SiGithub } from '@icons-pack/react-simple-icons';
import type { WebContainer } from '@webcontainer/api';
import {
  ArrowRight,
  Clock,
  FileCode2,
  FolderCheck,
  Loader2,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { deleteCloudProject } from '@/lib/cloud-sync';
import {
  clearVfs,
  deleteOpfsProject,
  listOpfsProjects,
  type ProjectMeta,
  restoreVfsFromOpfs,
  saveVfsToOpfs,
} from '@/lib/opfs';

interface ProjectInitializerProps {
  container: WebContainer;
  onComplete: (projectId: string, projectName: string) => void;
}

const expressTemplate = {
  'package.json': {
    file: {
      contents: JSON.stringify(
        {
          name: 'express-starter',
          scripts: { start: 'node index.js' },
          dependencies: { express: 'latest' },
        },
        null,
        2,
      ),
    },
  },
  'index.js': {
    file: {
      contents: `const express = require('express');\nconst app = express();\n\napp.get('/', (req, res) => {\n  res.send('Hello from WebContainer!');\n});\n\napp.listen(3000, () => {\n  console.log('Server is running on port 3000');\n});`,
    },
  },
};

const blankTemplate = {
  'package.json': {
    file: { contents: JSON.stringify({ name: 'blank-project' }, null, 2) },
  },
  'index.ts': {
    file: {
      contents: `const message: string = 'Hello World';\nconsole.log(message);`,
    },
  },
};

function generateProjectId(): string {
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatDate(timestamp: number): string {
  if (timestamp === 0) return '不明';
  return new Date(timestamp).toLocaleString('ja-JP', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * WebContainer 内に TypeScript Language Server をグローバルインストールする関数
 * (プロジェクト完了前に1度だけ実行され、既に存在する場合はスキップ)
 */
async function ensureGlobalLspInstalled(
  container: WebContainer,
  setLoadingMessage: (msg: string) => void,
) {
  try {
    // 1. 既にグローバルインストール済みかチェック
    const checkProcess = await container.spawn('typescript-language-server', [
      '--version',
    ]);
    const exitCode = await checkProcess.exit;

    if (exitCode === 0) {
      // 既にインストール済みであればスキップ
      return;
    }
  } catch {
    // コマンドが存在せずエラーになった場合はインストールへ進む
  }

  // 2. グローバルに LSP と TypeScript をインストール
  setLoadingMessage('TypeScript 言語サーバー (LSP) をグローバル準備中...');
  try {
    const installProcess = await container.spawn('npm', [
      'install',
      '-g',
      'typescript-language-server',
      'typescript',
    ]);
    await installProcess.exit;
  } catch (error) {
    console.error('Failed to install global TypeScript LSP:', error);
  }
}

export function ProjectInitializer({
  container,
  onComplete,
}: ProjectInitializerProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [repoUrl, setRepoUrl] = useState('');
  const [savedProjects, setSavedProjects] = useState<ProjectMeta[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(true);

  // プロジェクト一覧の読み込み
  useEffect(() => {
    let isMounted = true;
    async function loadProjects() {
      setIsLoadingProjects(true);
      const projects = await listOpfsProjects();
      if (isMounted) {
        setSavedProjects(projects);
        setIsLoadingProjects(false);
      }
    }
    loadProjects();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleRestoreProject = async (project: ProjectMeta) => {
    setIsLoading(true);
    setLoadingMessage(`${project.projectName} を復元中...`);
    try {
      await clearVfs(container);
      const restored = await restoreVfsFromOpfs(container, project.projectId);
      if (restored) {
        // エディタ起動前に LSP をセットアップ
        await ensureGlobalLspInstalled(container, setLoadingMessage);
        onComplete(project.projectId, project.projectName);
      } else {
        alert('プロジェクトの復元に失敗しました。');
      }
    } catch (error) {
      console.error(error);
      alert('復元中にエラーが発生しました。');
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteProject = async (project: ProjectMeta) => {
    const confirmed = window.confirm(
      `"${project.projectName}" を削除してよろしいですか？\nこの操作は元に戻せません。`,
    );
    if (!confirmed) return;

    await deleteOpfsProject(project.projectId);
    await deleteCloudProject(project.projectId);
    setSavedProjects((prev) =>
      prev.filter((p) => p.projectId !== project.projectId),
    );
  };

  const handleMountTemplate = async (templateName: 'blank' | 'express') => {
    setIsLoading(true);
    setLoadingMessage(`${templateName} テンプレートを展開中...`);
    try {
      await clearVfs(container);
      const tree = templateName === 'express' ? expressTemplate : blankTemplate;
      await container.mount(tree);

      const projectId = generateProjectId();
      const projectName =
        templateName === 'express' ? 'express-starter' : 'blank-project';

      if (templateName === 'express') {
        setLoadingMessage('npm install を実行中...');
        const installProcess = await container.spawn('npm', ['install']);
        await installProcess.exit;
      }

      await saveVfsToOpfs(container, projectId, projectName);

      // エディタ起動前に LSP をセットアップ
      await ensureGlobalLspInstalled(container, setLoadingMessage);

      onComplete(projectId, projectName);
    } catch (error) {
      console.error(error);
      alert('テンプレートの展開に失敗しました。');
    } finally {
      setIsLoading(false);
    }
  };

  const handleImportGitHub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl) return;

    setIsLoading(true);
    setLoadingMessage('GitHubからリポジトリをダウンロード中...');
    try {
      await clearVfs(container);
      const cleanRepo = repoUrl.replace('https://github.com/', '');
      const process = await container.spawn('npx', [
        '-y',
        'tiged',
        cleanRepo,
        './',
        '--force',
      ]);
      const exitCode = await process.exit;

      if (exitCode !== 0) {
        throw new Error('リポジトリの取得に失敗しました');
      }

      setLoadingMessage('npm install を実行中...');
      const installProcess = await container.spawn('npm', ['install']);
      await installProcess.exit;

      const projectId = generateProjectId();
      const projectName = cleanRepo.split('/').pop() || cleanRepo;

      await saveVfsToOpfs(container, projectId, projectName);

      // エディタ起動前に LSP をセットアップ
      await ensureGlobalLspInstalled(container, setLoadingMessage);

      onComplete(projectId, projectName);
    } catch (error) {
      console.error(error);
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      alert(`インポートエラー: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center gap-4 bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">{loadingMessage}</p>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col items-center justify-center bg-background p-6 overflow-y-auto">
      <div className="max-w-2xl w-full space-y-8 py-8">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">
            Welcome to Web IDE
          </h1>
          <p className="text-muted-foreground text-sm">
            新しいプロジェクトを始めるか、保存済みプロジェクトを再開してください。
          </p>
        </div>

        {/* 保存済みプロジェクト一覧 */}
        {isLoadingProjects ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            <span className="ml-2 text-sm text-muted-foreground">
              保存済みプロジェクトを読み込み中...
            </span>
          </div>
        ) : (
          savedProjects.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <FolderCheck className="h-4 w-4" />
                保存済みプロジェクト
              </h2>
              <div className="space-y-2">
                {savedProjects.map((project) => (
                  <Card
                    key={project.projectId}
                    className="border-primary/30 bg-primary/5 hover:border-primary transition-colors"
                  >
                    <CardHeader className="flex flex-row items-center justify-between py-3 px-4">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 bg-primary/10 rounded-md text-primary flex-shrink-0">
                          <FolderCheck className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <CardTitle className="text-sm truncate">
                            {project.projectName}
                          </CardTitle>
                          <CardDescription className="text-xs flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDate(project.updatedAt)}
                          </CardDescription>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <Button
                          size="sm"
                          onClick={() => handleRestoreProject(project)}
                        >
                          再開する
                          <ArrowRight className="ml-1 h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          onClick={() => handleDeleteProject(project)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            </div>
          )
        )}

        {/* セパレーター（保存済みプロジェクトがある場合） */}
        {savedProjects.length > 0 && (
          <div className="relative flex items-center justify-center">
            <Separator className="w-full" />
            <span className="absolute bg-background px-3 text-xs uppercase text-muted-foreground font-medium">
              New Project
            </span>
          </div>
        )}

        {/* 新規プロジェクト作成 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card
            className="cursor-pointer hover:border-primary transition-colors"
            onClick={() => handleMountTemplate('blank')}
          >
            <CardHeader className="flex flex-col items-center text-center pb-2">
              <FileCode2 className="h-8 w-8 text-muted-foreground mb-2" />
              <CardTitle className="text-base">Blank Project</CardTitle>
              <CardDescription>まっさらな状態から始める</CardDescription>
            </CardHeader>
          </Card>

          <Card
            className="cursor-pointer hover:border-primary transition-colors"
            onClick={() => handleMountTemplate('express')}
          >
            <CardHeader className="flex flex-col items-center text-center pb-2">
              <Terminal className="h-8 w-8 text-blue-500 mb-2" />
              <CardTitle className="text-base">Node.js (Express)</CardTitle>
              <CardDescription>Webサーバーの標準テンプレート</CardDescription>
            </CardHeader>
          </Card>
        </div>

        <div className="relative flex items-center justify-center">
          <Separator className="w-full" />
          <span className="absolute bg-background px-3 text-xs uppercase text-muted-foreground font-medium">
            Or
          </span>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <SiGithub className="h-5 w-5" /> Import from GitHub
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleImportGitHub} className="flex gap-2">
              <Input
                type="text"
                placeholder="user/repo (e.g. vitejs/vite/playground/react)"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                className="flex-1"
              />
              <Button type="submit" disabled={!repoUrl}>
                Import <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            </form>
            <p className="text-xs text-muted-foreground mt-2">
              ※ <code>git clone</code> の代わりに ZIP
              経由でファイルを展開します。
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
