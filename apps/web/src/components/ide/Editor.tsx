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
import { lspManager } from '@/lib/lsp-manager';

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

function getLanguageId(path: string): string {
  const ext = path?.split('.').pop()?.toLowerCase();
  switch (ext) {
    case 'ts':
      return 'typescript';
    case 'tsx':
      return 'typescriptreact';
    case 'js':
      return 'javascript';
    case 'jsx':
      return 'javascriptreact';
    default:
      return 'typescript';
  }
}

export function Editor({ container, filePath, initialContent }: EditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: initialContentは初期値想定のため
  useEffect(() => {
    if (!editorRef.current) return;

    let isDisposed = false;
    let debounceTimer: ReturnType<typeof setTimeout>;
    let clientTransport: Transport | null = null;

    const setupAndMount = async () => {
      const isScriptFile =
        filePath?.endsWith('.ts') ||
        filePath?.endsWith('.tsx') ||
        filePath?.endsWith('.js') ||
        filePath?.endsWith('.jsx');

      let lspExtension: Extension[] = [];

      if (isScriptFile) {
        clientTransport = await lspManager.createTransport(container);

        if (clientTransport && !isDisposed) {
          const formattedPath = filePath.startsWith('/')
            ? filePath
            : `/${filePath}`;

          lspExtension = languageServerWithTransport({
            rootUri: 'file:///',
            workspaceFolders: [{ name: 'workspace', uri: 'file:///' }],
            documentUri: `file://${formattedPath}`,
            languageId: getLanguageId(filePath),
            transport: clientTransport,
          });
        }
      }

      if (isDisposed || !editorRef.current) return;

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

      const view = new EditorView({
        state,
        parent: editorRef.current,
      });

      viewRef.current = view;
    };

    setupAndMount();

    return () => {
      isDisposed = true;
      clearTimeout(debounceTimer);
      if (viewRef.current) {
        viewRef.current.destroy();
        viewRef.current = null;
      }
      if (clientTransport) {
        clientTransport.close();
      }
    };
  }, [container, filePath]);

  return (
    <div className="h-full w-full bg-background text-foreground overflow-hidden">
      <div ref={editorRef} className="h-full" />
    </div>
  );
}
