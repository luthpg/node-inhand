import type { WebContainer, WebContainerProcess } from '@webcontainer/api';
import type { Transport } from 'codemirror-languageserver';

class LSPManager {
  private static instance: LSPManager;
  private process: WebContainerProcess | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array | string> | null =
    null;
  private buffer = new Uint8Array(0);

  private isStarting = false;
  private isInitialized = false;
  private cachedInitResponseResult: unknown = null;

  private clients = new Set<ClientTransport>();
  private requestIdMap = new Map<number | string, ClientTransport>();

  private constructor() {}

  public static getInstance(): LSPManager {
    if (!LSPManager.instance) {
      LSPManager.instance = new LSPManager();
    }
    return LSPManager.instance;
  }

  /**
   * CodeMirror インスタンスごとの Transport を生成する
   */
  public async createTransport(
    container: WebContainer,
  ): Promise<Transport | null> {
    await this.ensureProcessStarted(container);
    if (!this.process) return null;

    const client = new ClientTransport(this);
    this.clients.add(client);
    return client;
  }

  public removeClient(client: ClientTransport) {
    this.clients.delete(client);
    for (const [id, c] of this.requestIdMap.entries()) {
      if (c === client) {
        this.requestIdMap.delete(id);
      }
    }
  }

  private async ensureProcessStarted(container: WebContainer) {
    if (this.process) return;

    if (this.isStarting) {
      while (this.isStarting) {
        await new Promise((r) => setTimeout(r, 100));
      }
      return;
    }

    this.isStarting = true;
    try {
      console.log('[LSPManager] typescript-language-server を起動中...');
      this.process = await container.spawn('typescript-language-server', [
        '--stdio',
      ]);
      this.writer = this.process.input.getWriter();

      this.listenOutput();

      this.process.exit.then((code) => {
        console.warn(`[LSPManager] LSP プロセスが終了しました (code: ${code})`);
        this.cleanup();
      });
    } catch (err) {
      console.error('[LSPManager] LSP プロセスの起動に失敗しました:', err);
      this.cleanup();
    } finally {
      this.isStarting = false;
    }
  }

  private cleanup() {
    this.process = null;
    this.writer = null;
    this.isInitialized = false;
    this.cachedInitResponseResult = null;
    this.buffer = new Uint8Array(0);
    this.requestIdMap.clear();
  }

  /**
   * CodeMirror (クライアント) から LSP サーバーへのメッセージ処理
   */
  public handleClientMessage(client: ClientTransport, messageStr: string) {
    try {
      const msg = JSON.parse(messageStr);

      // 1. 重複 initialize リクエストの擬似応答
      if (msg.method === 'initialize') {
        if (this.isInitialized && this.cachedInitResponseResult) {
          queueMicrotask(() => {
            const fakeResponse = {
              jsonrpc: '2.0',
              id: msg.id,
              result: this.cachedInitResponseResult,
            };
            client.emitMessage(JSON.stringify(fakeResponse));
          });
          return;
        }
        if (msg.id !== undefined) {
          this.requestIdMap.set(msg.id, client);
        }
      } else if (msg.method === 'initialized') {
        if (this.isInitialized) {
          // すでに初期化済みの場合はサーバーへ通知を送らない
          return;
        }
      } else {
        if (msg.id !== undefined) {
          this.requestIdMap.set(msg.id, client);
        }
      }

      this.sendToProcess(messageStr);
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e));
      console.error('[LSPManager] JSONパースエラー:', error);
      client.emitError(error);
      this.sendToProcess(messageStr);
    }
  }

  private sendToProcess(messageStr: string) {
    if (!this.writer) return;

    const encodedMessage = new TextEncoder().encode(messageStr);
    const header = `Content-Length: ${encodedMessage.length}\r\n\r\n`;
    const headerBytes = new TextEncoder().encode(header);

    const fullBytes = new Uint8Array(
      headerBytes.length + encodedMessage.length,
    );
    fullBytes.set(headerBytes, 0);
    fullBytes.set(encodedMessage, headerBytes.length);

    this.writer.write(fullBytes).catch((err) => {
      const error = err instanceof Error ? err : new Error(String(err));
      console.error('[LSPManager] 書き込みエラー:', error);
      for (const client of this.clients) {
        client.emitError(error);
      }
    });
  }

  private listenOutput() {
    if (!this.process) return;

    this.process.output
      .pipeTo(
        new WritableStream({
          write: (chunk: string | Uint8Array) => {
            const chunkBytes =
              typeof chunk === 'string'
                ? new TextEncoder().encode(chunk)
                : chunk;

            const newBuf = new Uint8Array(
              this.buffer.length + chunkBytes.length,
            );
            newBuf.set(this.buffer, 0);
            newBuf.set(chunkBytes, this.buffer.length);
            this.buffer = newBuf;

            this.processBuffer();
          },
        }),
      )
      .catch((err) => {
        const error = err instanceof Error ? err : new Error(String(err));
        console.error('[LSPManager] ストリーム受信エラー:', error);
        for (const client of this.clients) {
          client.emitError(error);
        }
      });
  }

  private processBuffer() {
    while (true) {
      const headerEnd = this.findHeaderEnd();
      if (headerEnd === -1) break;

      const headerBytes = this.buffer.slice(0, headerEnd);
      const headerText = new TextDecoder('ascii').decode(headerBytes);
      const match = headerText.match(/Content-Length:\s*(\d+)/i);

      if (!match) {
        // LSPヘッダー以外の不要ログを破棄
        this.buffer = this.buffer.slice(headerEnd + 4);
        continue;
      }

      const contentLength = parseInt(match[1], 10);
      const totalLength = headerEnd + 4 + contentLength;

      if (this.buffer.length < totalLength) {
        break; // データが揃うまで待機
      }

      const bodyBytes = this.buffer.slice(headerEnd + 4, totalLength);
      this.buffer = this.buffer.slice(totalLength);

      const messageStr = new TextDecoder('utf-8').decode(bodyBytes);
      this.dispatchServerMessage(messageStr);
    }
  }

  private findHeaderEnd(): number {
    for (let i = 0; i < this.buffer.length - 3; i++) {
      if (
        this.buffer[i] === 13 &&
        this.buffer[i + 1] === 10 &&
        this.buffer[i + 2] === 13 &&
        this.buffer[i + 3] === 10
      ) {
        return i;
      }
    }
    return -1;
  }

  private dispatchServerMessage(messageStr: string) {
    try {
      const msg = JSON.parse(messageStr);

      // 1. リクエストに対するレスポンスの場合
      if (
        msg.id !== undefined &&
        (msg.result !== undefined || msg.error !== undefined)
      ) {
        const client = this.requestIdMap.get(msg.id);
        if (client) {
          this.requestIdMap.delete(msg.id);

          // initialize の応答結果をキャッシュ
          if (!this.isInitialized && msg.result && msg.result.capabilities) {
            this.isInitialized = true;
            this.cachedInitResponseResult = msg.result;
          }

          client.emitMessage(messageStr);
          return;
        }
      }

      // 2. 通知（textDocument/publishDiagnostics 等）は全クライアントにブロードキャスト
      for (const client of this.clients) {
        client.emitMessage(messageStr);
      }
    } catch {
      for (const client of this.clients) {
        client.emitMessage(messageStr);
      }
    }
  }
}

export class ClientTransport implements Transport {
  private manager: LSPManager;
  private messageCallback: ((message: string) => void) | null = null;
  private closeCallback: (() => void) | null = null;
  private errorCallback: ((error: Error) => void) | null = null;

  constructor(manager: LSPManager) {
    this.manager = manager;
  }

  public send(message: string): void {
    this.manager.handleClientMessage(this, message);
  }

  public onMessage(callback: (message: string) => void): void {
    this.messageCallback = callback;
  }

  public onClose(callback: () => void): void {
    this.closeCallback = callback;
  }

  public onError(callback: (error: Error) => void): void {
    this.errorCallback = callback;
  }

  public emitMessage(message: string) {
    if (this.messageCallback) {
      this.messageCallback(message);
    }
  }

  public emitError(error: Error) {
    if (this.errorCallback) {
      this.errorCallback(error);
    }
  }

  public close(): void {
    this.manager.removeClient(this);
    if (this.closeCallback) {
      this.closeCallback();
    }
  }
}

export const lspManager = LSPManager.getInstance();
