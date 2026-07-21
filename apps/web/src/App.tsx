import { useEffect, useState } from 'react';
import { getWebContainer } from '@/lib/webcontainer';
import type { WebContainer } from '@webcontainer/api';

export default function App() {
  const [status, setStatus] = useState<string>('WebContainer を初期化中...');
  const [container, setContainer] = useState<WebContainer | null>(null);

  useEffect(() => {
    let isMounted = true;

    getWebContainer()
      .then((container) => {
        if (isMounted) {
          setStatus('✅ WebContainer の起動に成功しました！');
          setContainer(container);
        }
      })
      .catch((err: Error) => {
        if (isMounted) setStatus(`❌ エラー: ${err.message}`);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div style={{ padding: '20px', fontFamily: 'sans-serif' }}>
      <h2>Mobile IDE - セットアップ検証</h2>
      <p>
        <strong>Cross-Origin Isolation:</strong>{' '}
        {window.crossOriginIsolated ? '有効 (OK)' : '無効 (NG)'}
      </p>
      <p>
        <strong>ステータス:</strong> {status}
      </p>
    </div>
  );
}
