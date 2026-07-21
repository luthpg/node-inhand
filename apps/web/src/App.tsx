// apps/web/src/App.tsx

import type { WebContainer } from '@webcontainer/api';
import { Code2, Menu, TerminalSquare } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Editor } from '@/components/ide/Editor';
// プレースホルダーコンポーネント（後述）
import { FileTree } from '@/components/ide/FileTree';
import { Terminal } from '@/components/ide/Terminal';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { getWebContainer } from '@/lib/webcontainer';

export default function App() {
  const [container, setContainer] = useState<WebContainer | null>(null);
  const [activeFile, setActiveFile] = useState<string | null>(null);

  useEffect(() => {
    getWebContainer().then(setContainer).catch(console.error);
  }, []);

  if (!container) {
    return (
      <div className="flex h-screen items-center justify-center">
        Loading WebContainer...
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground overflow-hidden">
      {/* Header */}
      <header className="flex h-12 items-center justify-between border-b px-4 shrink-0">
        <div className="flex items-center gap-2">
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon-sm">
                <Menu className="size-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[80vw] sm:w-[300px] p-0">
              <SheetHeader className="p-4 border-b">
                <SheetTitle>Explorer</SheetTitle>
              </SheetHeader>
              <FileTree
                container={container}
                onFileSelect={(path) => setActiveFile(path)}
              />
            </SheetContent>
          </Sheet>
          <span className="font-semibold text-sm truncate">
            {activeFile || 'No file selected'}
          </span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-hidden flex flex-col">
        <Tabs defaultValue="editor" className="flex-1 flex flex-col">
          <TabsList className="w-full justify-start rounded-none border-b h-10 px-2 shrink-0">
            <TabsTrigger value="editor" className="gap-2">
              <Code2 className="size-4" /> Code
            </TabsTrigger>
            <TabsTrigger value="terminal" className="gap-2">
              <TerminalSquare className="size-4" /> Terminal
            </TabsTrigger>
          </TabsList>

          <TabsContent
            value="editor"
            className="flex-1 mt-0 h-full overflow-hidden"
          >
            {activeFile ? (
              <Editor container={container} filepath={activeFile} />
            ) : (
              <div className="flex h-full items-center justify-center text-muted-foreground">
                Select a file from the explorer
              </div>
            )}
          </TabsContent>

          <TabsContent
            value="terminal"
            className="flex-1 mt-0 h-full overflow-hidden"
          >
            <Terminal container={container} />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
