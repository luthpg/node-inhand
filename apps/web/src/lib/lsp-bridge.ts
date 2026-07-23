import type { WebContainerProcess } from '@webcontainer/api';

export class WebContainerLSPTransport {
  private process: WebContainerProcess;
  private writer: WritableStreamDefaultWriter<string>;
  private buffer: Uint8Array = new Uint8Array(0);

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
    const encodedMessage = new TextEncoder().encode(message);
    const header = `Content-Length: ${encodedMessage.length}\r\n\r\n`;
    const fullPacket = header + message;
    this.writer.write(fullPacket);
  }

  public close() {
    this.writer.close();
    this.process.kill();
    if (this.onclose) this.onclose();
  }

  private startListening() {
    // WebContainerのstdoutからLSPの応答を読み取る
    this.process.output
      .pipeTo(
        new WritableStream({
          write: (chunk: string | Uint8Array) => {
            const chunkBytes =
              typeof chunk === 'string'
                ? new TextEncoder().encode(chunk)
                : chunk;

            // バッファの結合
            const newBuffer = new Uint8Array(
              this.buffer.length + chunkBytes.length,
            );
            newBuffer.set(this.buffer, 0);
            newBuffer.set(chunkBytes, this.buffer.length);
            this.buffer = newBuffer;

            this.processBuffer();
          },
        }),
      )
      .catch((err) => {
        if (this.onerror) {
          this.onerror(err instanceof Error ? err : new Error(String(err)));
        }
      });
  }

  private processBuffer() {
    while (true) {
      const headerText = new TextDecoder('latin1').decode(this.buffer);
      const headerEndIndex = headerText.indexOf('\r\n\r\n');
      if (headerEndIndex === -1) break;

      const headerPart = headerText.slice(0, headerEndIndex);
      const contentLengthMatch = headerPart.match(/Content-Length:\s*(\d+)/i);

      if (!contentLengthMatch) {
        // LSPヘッダー以外の不要なログ（npxの出力等）をスキップ
        const headerByteLength = new TextEncoder().encode(
          `${headerPart}\r\n\r\n`,
        ).length;
        this.buffer = this.buffer.slice(headerByteLength);
        continue;
      }

      const contentLength = parseInt(contentLengthMatch[1], 10);
      const headerByteLength = new TextEncoder().encode(
        `${headerPart}\r\n\r\n`,
      ).length;

      // 受信バイト数が足りない場合は次のチャンクを待つ
      if (this.buffer.length < headerByteLength + contentLength) {
        break;
      }

      // ボディ（ペイロード）の抽出
      const messageBytes = this.buffer.slice(
        headerByteLength,
        headerByteLength + contentLength,
      );
      this.buffer = this.buffer.slice(headerByteLength + contentLength);

      const message = new TextDecoder('utf-8').decode(messageBytes);
      if (this.onmessage) {
        this.onmessage(message);
      }
    }
  }
}
