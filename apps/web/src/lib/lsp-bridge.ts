import type { WebContainerProcess } from '@webcontainer/api';

export class WebContainerLSPTransport {
  private process: WebContainerProcess;
  private writer: WritableStreamDefaultWriter<string>;

  // クライアント側から登録されるコールバック
  public onmessage: ((data: string) => void) | null = null;
  public onerror: ((error: Error) => void) | null = null;
  public onclose: (() => void) | null = null;

  constructor(process: WebContainerProcess) {
    this.process = process;
    this.writer = process.input.getWriter();
    this.startListening();
  }

  // CodeMirror (LSP Client) から呼ばれる送信メソッド
  public send(message: string) {
    // LSP規格に準拠したヘッダーを付与してWebContainerのstdinへ書き込む
    const content = `Content-Length: ${new TextEncoder().encode(message).length}\r\n\r\n${message}`;
    this.writer.write(content);
  }

  public close() {
    this.writer.close();
    this.process.kill();
    if (this.onclose) this.onclose();
  }

  private startListening() {
    let buffer = '';

    // WebContainerのstdoutからLSPの応答を読み取る
    this.process.output
      .pipeTo(
        new WritableStream({
          write: (chunk) => {
            buffer += chunk;
            this.processBuffer(buffer, (newBuffer, message) => {
              buffer = newBuffer;
              if (this.onmessage) {
                this.onmessage(message);
              }
            });
          },
        }),
      )
      .catch((err) => {
        if (this.onerror) {
          this.onerror(err instanceof Error ? err : new Error(String(err)));
        }
      });
  }

  // LSPの「Content-Length」ヘッダーを解析してJSONペイロードを切り出す処理
  private processBuffer(
    buffer: string,
    onMessageExtracted: (remainingBuffer: string, message: string) => void,
  ) {
    while (true) {
      const match = buffer.match(/^Content-Length: (\d+)\r\n\r\n/);
      if (!match) break;

      const headerLength = match[0].length;
      const contentLength = parseInt(match[1], 10);

      if (buffer.length < headerLength + contentLength) {
        break; // ペイロードがまだ全て届いていない場合は待つ
      }

      const message = buffer.slice(headerLength, headerLength + contentLength);
      const remainingBuffer = buffer.slice(headerLength + contentLength);

      onMessageExtracted(remainingBuffer, message);
      buffer = remainingBuffer;
    }
  }
}
