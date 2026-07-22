import { ExternalLink, EyeOff, Globe, RotateCw } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useIDEStore } from '@/store/useIDEStore';

export function Preview() {
  const { previewUrl, setShowPreview } = useIDEStore();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeKey, setIframeKey] = useState(0);

  const handleRefresh = () => {
    setIframeKey((prev) => prev + 1);
  };

  if (!previewUrl) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-background text-muted-foreground p-4 text-center border-l">
        <Globe className="h-10 w-10 mb-2 opacity-30" />
        <p className="text-sm font-medium">開発サーバー未起動</p>
        <p className="text-xs mt-1 text-muted-foreground/70">
          ターミナルで <code>npm start</code> や <code>npm run dev</code>{' '}
          を実行するとプレビューが表示されます
        </p>
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col bg-background border-l">
      {/* プレビューヘッダー */}
      <div className="h-9 min-h-[36px] border-b flex items-center justify-between px-2 bg-muted/20 gap-2">
        <div className="flex items-center gap-1 flex-1 min-w-0">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={handleRefresh}
            title="リロード"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </Button>

          <Input
            readOnly
            value={previewUrl}
            className="h-6 text-xs font-mono bg-background select-all flex-1"
          />
        </div>

        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-7 w-7" asChild>
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              title="新しいタブで開く"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setShowPreview(false)}
            title="プレビューを非表示"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* iframe 表示エリア */}
      <div className="flex-1 bg-white relative">
        <iframe
          key={iframeKey}
          ref={iframeRef}
          src={previewUrl}
          className="w-full h-full border-0"
          title="WebContainer Preview"
        />
      </div>
    </div>
  );
}
