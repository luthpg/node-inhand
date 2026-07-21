import { WebContainer } from '@webcontainer/api';

let webcontainerInstance: WebContainer | null = null;
let bootPromise: Promise<WebContainer> | null = null;

/**
 * WebContainer のシングルトンインスタンスを取得する
 */
export async function getWebContainer(): Promise<WebContainer> {
  // すでに起動済みならそのまま返す
  if (webcontainerInstance) {
    return webcontainerInstance;
  }

  // 起動処理中なら、その Promise を使い回す（重複 boot を防止）
  if (!bootPromise) {
    bootPromise = WebContainer.boot().then((instance) => {
      webcontainerInstance = instance;
      return instance;
    });
  }

  return bootPromise;
}
