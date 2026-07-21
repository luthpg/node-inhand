import { vscodeDark } from '@uiw/codemirror-theme-vscode';
import CodeMirror, {
  type Extension,
  type ReactCodeMirrorRef,
} from '@uiw/react-codemirror';
import type { WebContainer } from '@webcontainer/api';
import { languageServer } from 'codemirror-languageserver';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WebContainerLSPTransport } from '@/lib/lsp-bridge';
import { javascript } from '@codemirror/lang-javascript';
import { autocompletion, closeBrackets } from '@codemirror/autocomplete';

interface EditorProps {
  container: WebContainer;
  filepath: string;
}

export function Editor({ container, filepath }: EditorProps) {
  const [code, setCode] = useState('');
  const [lspExtension, setLspExtension] = useState<Extension | null>(null);
  const editorRef = useRef<ReactCodeMirrorRef>(null);

  useEffect(() => {
    // 1. ファイル内容の読み込み (VFS連携のスケルトン)
    const loadFile = async () => {
      try {
        const content = await container.fs.readFile(filepath, 'utf-8');
        setCode(content);
      } catch (err) {
        setCode(`// Failed to load ${filepath}\n`);
      }
    };
    loadFile();

    // 2. LSPサーバーの起動と通信設定
    let transport: WebContainerLSPTransport;

    const initLSP = async () => {
      // WebContainer内でLSPを起動 (プロジェクト内にTS/TS-LSPがインストールされている前提)
      const lspProcess = await container.spawn('npx', [
        'typescript-language-server',
        '--stdio',
      ]);

      transport = new WebContainerLSPTransport(lspProcess);

      // codemirror-languageserver の初期化
      const lsExtension = languageServer({
        // serverUriは内部でWebSocketを生成する仕様だが、
        // 今回は自作の transport を無理やり割り当てて通信させる
        serverUri: 'ws://localhost', // ダミーURL
        rootUri: 'file:///',
        documentUri: `file:///${filepath}`,
        languageId:
          filepath.endsWith('.ts') || filepath.endsWith('.tsx')
            ? 'typescript'
            : 'javascript',
        connection: {
          // send と onmessage/onclose 等を自作ブリッジに繋ぎ込む
          send: (msg) => transport.send(JSON.stringify(msg)),
          onMessage: (cb) => {
            transport.onmessage = (msg) => cb(JSON.parse(msg));
          },
          onClose: (cb) => {
            transport.onclose = cb;
          },
          onError: (cb) => {
            transport.onerror = cb;
          },
        },
      });

      setLspExtension(lsExtension);
    };

    initLSP();

    return () => {
      transport?.close();
    };
  }, [filepath, container]);

  // Virtual Input Bar用のキー挿入ハンドラ
  const insertText = (text: string) => {
    const view = editorRef.current?.view;
    if (view) {
      const { state } = view;
      const selection = state.selection.main;
      view.dispatch({
        changes: { from: selection.from, to: selection.to, insert: text },
        selection: { anchor: selection.from + text.length },
      });
      view.focus();
    }
  };

  const isTypeScript = filepath.endsWith('.ts') || filepath.endsWith('.tsx');
  const hasJsx = filepath.endsWith('.tsx') || filepath.endsWith('.jsx');
  const langExt = useMemo(
    () => javascript({ typescript: isTypeScript || true, jsx: hasJsx }),
    [isTypeScript, hasJsx],
  );

  return (
    <div className="flex flex-col h-full relative overflow-hidden bg-[#1e1e1e]">
      {/* Virtual Input Bar */}
      <div className="flex-none flex items-center gap-1 overflow-x-auto border-b border-gray-700 bg-[#2d2d2d] p-1 scrollbar-hide z-10 shadow-sm">
        {['Tab', 'Esc', '{', '}', '[', ']', '(', ')', '<', '>', '/', '=>'].map(
          (key) => (
            <Button
              key={key}
              variant="secondary"
              size="sm"
              onClick={() => insertText(key === 'Tab' ? '\t' : key)}
              className="shrink-0 h-8 px-3 font-mono text-xs bg-[#3d3d3d] hover:bg-[#4d4d4d] text-gray-200 border-none"
            >
              {key}
            </Button>
          ),
        )}
      </div>

      {/* CodeMirror */}
      <div className="flex-1 overflow-auto relative">
        <CodeMirror
          ref={editorRef}
          value={code}
          height="100%"
          theme={vscodeDark}
          extensions={[
            // TypeScript & JSX/TSX のシンタックスハイライトと基本解析
            langExt,
            // オートコンプリート（変数名やスニペット）
            autocompletion(),
            // 括弧の自動補完
            closeBrackets(),
            ...(lspExtension ? [lspExtension] : []), // LSP拡張を動的に追加
          ]}
          onChange={(value) => {
            setCode(value);
            // TODO: Local VFS (IndexedDB) と Cloudflare API へのバックグラウンド保存トリガー
          }}
          className="h-full text-base [&_.cm-scroller]:font-mono"
          basicSetup={{
            lineNumbers: true,
            highlightActiveLineGutter: true,
            highlightSpecialChars: true,
            history: true,
            foldGutter: true,
            drawSelection: true,
            dropCursor: true,
            allowMultipleSelections: true,
            indentOnInput: true,
            syntaxHighlighting: true,
            bracketMatching: true,
            closeBrackets: true,
            autocompletion: true,
            rectangularSelection: true,
            crosshairCursor: true,
            highlightActiveLine: true,
            highlightSelectionMatches: true,
            closeBracketsKeymap: true,
            defaultKeymap: true,
            searchKeymap: true,
            historyKeymap: true,
            foldKeymap: true,
            completionKeymap: true,
            lintKeymap: true,
          }}
        />
      </div>
    </div>
  );
}
