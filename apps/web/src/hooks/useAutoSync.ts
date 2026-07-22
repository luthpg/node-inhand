import type { IFSWatcher, WebContainer } from '@webcontainer/api';
import { useEffect, useState } from 'react';
import { syncToCloud } from '@/lib/cloud-sync';
import { saveVfsToOpfs } from '@/lib/opfs';

export type SyncState = 'idle' | 'saving' | 'saved' | 'error';

export function useAutoSync(
  container: WebContainer | null,
  projectId: string | null,
  projectName: string | null,
) {
  const [syncState, setSyncState] = useState<SyncState>('idle');

  useEffect(() => {
    if (!container || !projectId || !projectName) return;

    let debounceTimer: ReturnType<typeof setTimeout>;
    let watcher: IFSWatcher;

    const triggerSync = () => {
      setSyncState('saving');
      clearTimeout(debounceTimer);

      debounceTimer = setTimeout(async () => {
        try {
          // 1. OPFS へのローカル保存
          await saveVfsToOpfs(container, projectId, projectName);

          // 2. Cloudflare Workers へのバックグラウンドクラウド同期
          await syncToCloud(container, projectId, projectName);

          setSyncState('saved');
          setTimeout(() => setSyncState('idle'), 3000);
        } catch (error) {
          console.error('AutoSync Error:', error);
          setSyncState('error');
        }
      }, 2000);
    };

    try {
      watcher = container.fs.watch(
        '/',
        { recursive: true },
        (_event, filename) => {
          if (filename) {
            const filenameStr =
              typeof filename === 'string'
                ? filename
                : new TextDecoder().decode(filename);
            if (
              filenameStr.includes('node_modules') ||
              filenameStr.includes('.git')
            )
              return;
          }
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
  }, [container, projectId, projectName]);

  return { syncState };
}
