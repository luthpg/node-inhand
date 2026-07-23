import { css } from '@codemirror/lang-css';
import { html } from '@codemirror/lang-html';
import { javascript } from '@codemirror/lang-javascript';
import { json } from '@codemirror/lang-json';
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { WebContainer } from '@webcontainer/api';
import { basicSetup } from 'codemirror';
import {
  languageServerWithTransport,
  type Transport,
} from 'codemirror-languageserver';
import { useEffect, useRef, useState } from 'react';
import { WebContainerLSPTransport } from '@/lib/lsp-bridge';

interface EditorProps {
  container: WebContainer;
  filePath: string;
  initialContent: string;
}

// 拡張子から適切な言語拡張を取得するヘルパー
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
      return []; // 未対応の言語はプレーンテキストとして扱う
  }
}

export function Editor({ container, filePath, initialContent }: EditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [lspTransport, setLspTransport] =
    useState<WebContainerLSPTransport | null>(null);

  useEffect(() => {
    if (!editorRef.current) return;

    let debounceTimer: ReturnType<typeof setTimeout>;

    // 1. WebContainerへのファイル同期（デバウンス処理）
    const onDocChange = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        const content = update.state.doc.toString();

        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(async () => {
          try {
            // WebContainer側のファイルシステムに書き込む
            await container.fs.writeFile(filePath, content);
          } catch (error) {
            console.error('Failed to save file:', error);
          }
        }, 800);
      }
    });

    const initLSP = async () => {
      if (
        lspTransport == null &&
        (filePath?.endsWith('.ts') || filePath?.endsWith('.tsx'))
      ) {
        try {
          // WebContainer内でLSPプロセスを立ち上げる
          const lspProcess = await container.spawn('npx', [
            '--yes',
            'typescript-language-server',
            '--stdio',
          ]);
          const transport = new WebContainerLSPTransport(lspProcess);
          setLspTransport(transport);
          console.log('LSPプロセス起動成功');
        } catch (error) {
          console.error('LSPプロセス起動エラー:', error);
        }
      }
    };

    // CodeMirrorの初期化を非同期で行うラッパー
    const mountEditor = async () => {
      await initLSP();

      const transport: Transport = {
        send(message: string) {
          lspTransport?.send(message);
        },
        onMessage(callback: (message: string) => void) {
          if (lspTransport) {
            lspTransport.onmessage = (data: string) => {
              callback(data);
            };
          }
        },
        onClose(callback: () => void) {
          if (lspTransport) {
            lspTransport.onclose = callback;
          }
        },
        onError(callback: (error: Error) => void) {
          if (lspTransport) {
            lspTransport.onerror = callback;
          }
        },
        close() {
          lspTransport?.close();
        },
      };

      // LSP拡張の生成
      const lspExtension = lspTransport
        ? languageServerWithTransport({
            rootUri: 'file:///',
            workspaceFolders: null,
            documentUri: `file:///${filePath.startsWith('/') ? filePath : `/${filePath}`}`,
            languageId: 'typescript',
            transport,
          })
        : [];

      // 3. CodeMirror Stateの構築
      const state = EditorState.create({
        doc: initialContent,
        extensions: [
          basicSetup,
          getLanguageExtension(filePath), // 動的言語モード
          syntaxHighlighting(defaultHighlightStyle), // 構文ハイライト用スタイルの適用
          onDocChange, // ファイル保存連携
          lspExtension, // LSPによるAutocompletion & Lint
          // Tailwindと合わせるための簡易ダークテーマ（必要に応じてカスタマイズ）
          EditorView.theme({
            '&': { height: '100%', backgroundColor: 'transparent' },
            '.cm-scroller': { fontFamily: 'monospace' },
          }),
        ],
      });

      if (!editorRef.current) return;

      // Viewの構築
      const view = new EditorView({
        state,
        parent: editorRef.current,
      });

      viewRef.current = view;
    };

    mountEditor();

    // クリーンアップ処理
    return () => {
      clearTimeout(debounceTimer);
      viewRef.current?.destroy();
      lspTransport?.close();
    };
  }, [container, filePath, initialContent, lspTransport]); // filePathが変わるたびにエディタを再マウントする設計

  return (
    <div className="h-full w-full bg-background text-foreground overflow-hidden">
      <div ref={editorRef} className="h-full" />
    </div>
  );
}
