import type { WebContainer } from '@webcontainer/api';
import { ArrowRight, FileCode2, Github, Loader2, Terminal } from 'lucide-react';
import { useState } from 'react';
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

interface ProjectInitializerProps {
  container: WebContainer;
  onComplete: () => void;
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
  'index.js': {
    file: { contents: `console.log('Hello World');` },
  },
};

export function ProjectInitializer({
  container,
  onComplete,
}: ProjectInitializerProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [repoUrl, setRepoUrl] = useState('');

  const handleMountTemplate = async (templateName: 'blank' | 'express') => {
    setIsLoading(true);
    setLoadingMessage(`${templateName} テンプレートを展開中...`);
    try {
      const tree = templateName === 'express' ? expressTemplate : blankTemplate;
      await container.mount(tree);

      if (templateName === 'express') {
        setLoadingMessage('npm install を実行中...');
        const installProcess = await container.spawn('npm', ['install']);
        await installProcess.exit;
      }
      onComplete();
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

      onComplete();
    } catch (error: any) {
      console.error(error);
      alert(`インポートエラー: ${error.message}`);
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
    <div className="h-full w-full flex flex-col items-center justify-center bg-background p-6">
      <div className="max-w-2xl w-full space-y-8">
        <div className="text-center space-y-2">
          <h1 className="text-3xl font-bold tracking-tight">
            Welcome to Web IDE
          </h1>
          <p className="text-muted-foreground text-sm">
            新しいプロジェクトを始めるか、既存のリポジトリをインポートしてください。
          </p>
        </div>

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
              <Github className="h-5 w-5" /> Import from GitHub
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
