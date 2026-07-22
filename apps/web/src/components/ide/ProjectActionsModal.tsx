import { AlertTriangle, FolderSync, Loader2, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

interface ProjectActionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDiscard: () => Promise<void>;
  onSwitch: () => Promise<void>;
}

export function ProjectActionsModal({
  isOpen,
  onClose,
  onDiscard,
  onSwitch,
}: ProjectActionsModalProps) {
  const [mode, setMode] = useState<
    'menu' | 'confirm_discard' | 'confirm_switch'
  >('menu');
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    if (isProcessing) return;
    setMode('menu');
    onClose();
  };

  const handleExecuteDiscard = async () => {
    setIsProcessing(true);
    try {
      await onDiscard();
      setMode('menu');
      onClose();
    } catch (error) {
      console.error(error);
      alert('プロジェクトの破棄中にエラーが発生しました。');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleExecuteSwitch = async () => {
    setIsProcessing(true);
    try {
      await onSwitch();
      setMode('menu');
      onClose();
    } catch (error) {
      console.error(error);
      alert('プロジェクトの切り替え中にエラーが発生しました。');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-200">
      <Card className="w-full max-w-md relative bg-background border shadow-xl">
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-3 top-3 h-8 w-8 text-muted-foreground hover:text-foreground"
          onClick={handleClose}
          disabled={isProcessing}
        >
          <X className="h-4 w-4" />
        </Button>

        {mode === 'menu' && (
          <>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <FolderSync className="h-5 w-5 text-primary" />
                プロジェクト設定
              </CardTitle>
              <CardDescription>
                新しいプロジェクトに切り替えるか、現在のプロジェクトを完全消去できます。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 pt-2">
              <div className="border rounded-lg p-3 hover:border-primary transition-colors flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold flex items-center gap-1.5">
                    <FolderSync className="h-4 w-4 text-blue-500" />
                    プロジェクトの切り替え
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    初期化画面へ移動し、別のテンプレートやリポジトリを開きます。
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setMode('confirm_switch')}
                  disabled={isProcessing}
                >
                  切り替える
                </Button>
              </div>

              <div className="border border-destructive/30 rounded-lg p-3 bg-destructive/5 hover:border-destructive transition-colors flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-destructive flex items-center gap-1.5">
                    <Trash2 className="h-4 w-4" />
                    プロジェクトの破棄
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    ローカル保存データ（OPFS）とワークスペース全ファイルを完全削除します。
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => setMode('confirm_discard')}
                  disabled={isProcessing}
                >
                  破棄する
                </Button>
              </div>
            </CardContent>
          </>
        )}

        {mode === 'confirm_switch' && (
          <>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <FolderSync className="h-5 w-5 text-blue-500" />
                プロジェクト切り替えの確認
              </CardTitle>
              <CardDescription>
                現在のプロジェクトを閉じて、新しいプロジェクトを初期化しますか？
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-2">
              <p className="text-xs text-muted-foreground">
                未保存の変更がある場合は失われる可能性があります。
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setMode('menu')}
                  disabled={isProcessing}
                >
                  キャンセル
                </Button>
                <Button
                  size="sm"
                  onClick={handleExecuteSwitch}
                  disabled={isProcessing}
                >
                  {isProcessing && (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  )}
                  切り替えを実行
                </Button>
              </div>
            </CardContent>
          </>
        )}

        {mode === 'confirm_discard' && (
          <>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5" />
                プロジェクトの破棄
              </CardTitle>
              <CardDescription className="text-destructive/90 font-medium">
                本当に現在のプロジェクトを完全に破棄しますか？
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-2">
              <p className="text-xs text-muted-foreground bg-muted p-2.5 rounded border border-border">
                ※
                ローカルストレージ（OPFS）に保存されたすべてのデータおよび作業ファイルが削除されます。この操作は復元できません。
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setMode('menu')}
                  disabled={isProcessing}
                >
                  キャンセル
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleExecuteDiscard}
                  disabled={isProcessing}
                >
                  {isProcessing && (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  )}
                  完全に破棄する
                </Button>
              </div>
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}
