// apps/web/src/components/ide/Terminal.tsx

import type { WebContainer } from '@webcontainer/api';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as XTerm } from '@xterm/xterm';
import { useEffect, useRef } from 'react';
import '@xterm/xterm/css/xterm.css';

interface TerminalProps {
  container: WebContainer;
}

export function Terminal({ container }: TerminalProps) {
  const terminalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!terminalRef.current) return;

    const fitAddon = new FitAddon();
    const xterm = new XTerm({
      fontFamily: 'monospace',
      fontSize: 14,
      theme: { background: '#000000' }, // Tailwindのダークモードと合わせるなど調整可能
    });

    xterm.loadAddon(fitAddon);
    xterm.open(terminalRef.current);
    fitAddon.fit();

    let shellProcess: any;

    async function startShell() {
      // WebContainer内のシェルプロセスを起動
      shellProcess = await container.spawn('jsh');

      // シェルの出力をxtermにパイプ
      shellProcess.output.pipeTo(
        new WritableStream({
          write(data) {
            xterm.write(data);
          },
        }),
      );

      // xtermの入力をシェルプロセスに送信
      const input = shellProcess.input.getWriter();
      xterm.onData((data) => {
        input.write(data);
      });
    }

    startShell();

    // リサイズ監視
    const resizeObserver = new ResizeObserver(() => fitAddon.fit());
    resizeObserver.observe(terminalRef.current);

    return () => {
      resizeObserver.disconnect();
      shellProcess?.kill();
      xterm.dispose();
    };
  }, [container]);

  return <div ref={terminalRef} className="h-full w-full bg-black p-2" />;
}
