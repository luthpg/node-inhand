import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from '@codemirror/language';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { WebContainer } from '@webcontainer/api';
import { basicSetup } from 'codemirror';
import {
  languageServerWithTransport,
  type Transport,
} from 'codemirror-languageserver';
import { useEffect, useRef } from 'react';
import { WebContainerLSPTransport } from '@/lib/lsp-bridge';

interface EditorProps {
  container: WebContainer;
  filePath: string;
  initialContent: string;
}

function getLanguageExtension(path: string) {
  const ext = path?.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'ts':
    case 'tsx':
      return javascript({ typescript: true, jsx: true });
    case 'js':
    case 'jsx':
      return javascript({ jsx: true });
    case 'json':
    case 'jsonc':
      return json();
    case 'html':
      return html();
    case 'css':
      return css();
    default:
      return [];
  }
}

export function Editor({ container, filePath, initialContent }: EditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: LSP生存期間をレンダリングサイクルから分離
  useEffect(() => {
    if (!editorRef.current) return;

    let isDisposed = false;
    let transportInstance: WebContainerLSPTransport | null = null;
    let debounceTimer: ReturnType<typeof setTimeout>;

    const setupAndMount = async () => {
      const isTS = filePath?.endsWith('.ts') || filePath?.endsWith('.tsx');
      let lspExtension: Extension[] = [];

      // 1. TypeScriptファイルの場合のみLSPを準備
      if (isTS) {
        try {
          // グローバルインストール済みのコマンドを直接起動
          const lspProcess = await container.spawn(
            'typescript-language-server',
            ['--stdio'],
          );

          /* ※ もし PATH の認識問題でエラーになる場合は、
            --no-install フラグで npx を経由すると安全にグローバルから探索されます

          const lspProcess = await container.spawn('npx', [
            '--no-install',
            'typescript-language-server',
            '--stdio',
          ]);
          */

          if (isDisposed) {
            lspProcess.kill();
            return;
          }

          transportInstance = new WebContainerLSPTransport(lspProcess);

          const transport: Transport = {
            send(message: string) {
              transportInstance?.send(message);
            },
            onMessage(callback: (message: string) => void) {
              if (transportInstance) {
                transportInstance.onmessage = callback;
              }
            },
            onClose(callback: () => void) {
              if (transportInstance) {
                transportInstance.onclose = callback;
              }
            },
            onError(callback: (error: Error) => void) {
              if (transportInstance) {
                transportInstance.onerror = callback;
              }
            },
            close() {
              transportInstance?.close();
            },
          };

          // 相対パスの調整
          const formattedPath = filePath.startsWith('/')
            ? filePath
            : `/${filePath}`;

          lspExtension = languageServerWithTransport({
            rootUri: 'file:///', // WebContainer内のルート
            workspaceFolders: [{ name: 'workspace', uri: 'file:///' }],
            documentUri: `file://${formattedPath}`,
            languageId: 'typescript',
            transport,
          });
        } catch (error) {
          console.error('LSP Initialization failed:', error);
        }
      }

      if (isDisposed || !editorRef.current) return;

      // 2. WebContainerへのファイル書き込み同期 Listener
      const onDocChange = EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          const content = update.state.doc.toString();
          clearTimeout(debounceTimer);
          debounceTimer = setTimeout(async () => {
            try {
              await container.fs.writeFile(filePath, content);
            } catch (error) {
              console.error('Failed to save file:', error);
            }
          }, 800);
        }
      });

      // 3. エディタStateの構築
      const state = EditorState.create({
        doc: initialContent,
        extensions: [
          basicSetup,
          getLanguageExtension(filePath),
          syntaxHighlighting(defaultHighlightStyle),
          onDocChange,
          lspExtension,
          EditorView.theme({
            '&': { height: '100%', backgroundColor: 'transparent' },
            '.cm-scroller': { fontFamily: 'monospace' },
            '.cm-content': { fontSize: '1rem' },
            '.cm-line': { fontSize: '1rem' },
          }),
        ],
      });

      // 4. Viewの構築
      const view = new EditorView({
        state,
        parent: editorRef.current,
      });

      viewRef.current = view;
    };

    setupAndMount();

    // クリーンアップ
    return () => {
      isDisposed = true;
      clearTimeout(debounceTimer);
      if (viewRef.current) {
        viewRef.current.destroy();
        viewRef.current = null;
      }
      if (transportInstance) {
        transportInstance.close();
      }
    };
  }, [container, filePath]); // initialContent と lspTransport を依存配列から除外

  return (
    <div className="h-full w-full bg-background text-foreground overflow-hidden">
      <div ref={editorRef} className="h-full" />
    </div>
  );
}
