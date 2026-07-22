import type { WebContainer } from '@webcontainer/api';
import { useEffect, useState } from 'react';
import { syncToCloud } from '@/lib/cloud-sync';
import { saveVfsToOpfs } from '@/lib/opfs';

export type SyncState = 'idle' | 'saving' | 'saved' | 'error';

export function useAutoSync(
  container: WebContainer | null,
  projectId: string = 'default-project',
) {
  const [syncState, setSyncState] = useState<SyncState>('idle');

  useEffect(() => {
    if (!container) return;

    let debounceTimer: ReturnType<typeof setTimeout>;
    let watcher: any;

    const triggerSync = () => {
      setSyncState('saving');
      clearTimeout(debounceTimer);

      debounceTimer = setTimeout(async () => {
        try {
          // 1. OPFS へのローカル高速保存
          await saveVfsToOpfs(container);

          // 2. Cloudflare Workers へのバックグラウンドクラウド同期
          await syncToCloud(container, projectId);

          setSyncState('saved');
          // 3秒後にステータスを idle に戻す
          setTimeout(() => setSyncState('idle'), 3000);
        } catch (error) {
          console.error('AutoSync Error:', error);
          setSyncState('error');
        }
      }, 2000); // 2秒のデバウンス時間
    };

    try {
      watcher = container.fs.watch(
        '/',
        { recursive: true },
        (event, filename) => {
          if (
            filename &&
            (filename.includes('node_modules') || filename.includes('.git'))
          )
            return;
          triggerSync();
        },
      );
    } catch (err) {
      console.error('Failed to start fs.watch for AutoSync:', err);
    }

    return () => {
      clearTimeout(debounceTimer);
      if (watcher) watcher.close();
    };
  }, [container, projectId]);

  return { syncState };
}
