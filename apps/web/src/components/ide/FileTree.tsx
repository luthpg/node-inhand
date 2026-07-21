// apps/web/src/components/ide/FileTree.tsx

import type { WebContainer } from '@webcontainer/api';
import { File, Folder } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';

interface FileTreeProps {
  container: WebContainer;
  onFileSelect: (filepath: string) => void;
}

export function FileTree({ container, onFileSelect }: FileTreeProps) {
  const [files, setFiles] = useState<string[]>([]);

  useEffect(() => {
    // TODO: container.fs.readdir() などを再帰的に呼び出し、ツリー構造を構築する
    // 現在はスケルトンとしてダミーデータを表示
    setFiles(['package.json', 'src/index.js', 'src/utils.js']);
  }, [container]);

  return (
    <ScrollArea className="h-full">
      <div className="p-2 flex flex-col gap-1">
        {files.map((file) => (
          <Button
            key={file}
            variant="ghost"
            size="sm"
            className="justify-start font-normal h-8"
            onClick={() => onFileSelect(file)}
          >
            <File className="size-4 mr-2 shrink-0 text-muted-foreground" />
            <span className="truncate">{file}</span>
          </Button>
        ))}
      </div>
    </ScrollArea>
  );
}
