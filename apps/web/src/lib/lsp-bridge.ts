import type { WebContainerProcess } from '@webcontainer/api';

export class WebContainerLSPTransport {
  private process: WebContainerProcess;
  private writer: WritableStreamDefaultWriter<string>;
  private buffer: Uint8Array = new Uint8Array(0);

  public onmessage: ((data: string) => void) | null = null;
  public onerror: ((error: Error) => void) | null = null;
  public onclose: (() => void) | null = null;

  constructor(process: WebContainerProcess) {
    this.process = process;
    this.writer = process.input.getWriter();
    this.startListening();
  }

  public send(message: string) {
    const encodedMessage = new TextEncoder().encode(message);
    const header = `Content-Length: ${encodedMessage.length}\r\n\r\n`;
    const fullPacket = header + message;
    this.writer.write(fullPacket);
  }

  public close() {
    try {
      this.writer.close();
      this.process.kill();
    } catch {
      // 既に終了している場合は無視
    }
    if (this.onclose) this.onclose();
  }

  private startListening() {
    this.process.output
      .pipeTo(
        new WritableStream({
          write: (chunk: string | Uint8Array) => {
            const chunkBytes =
              typeof chunk === 'string'
                ? new TextEncoder().encode(chunk)
                : chunk;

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
    while (this.buffer.length > 0) {
      // バッファ内で \r\n\r\n のバイト列を探す
      let headerEndIndex = -1;
      for (let i = 0; i < this.buffer.length - 3; i++) {
        if (
          this.buffer[i] === 13 && // \r
          this.buffer[i + 1] === 10 && // \n
          this.buffer[i + 2] === 13 && // \r
          this.buffer[i + 3] === 10 // \n
        ) {
          headerEndIndex = i;
          break;
        }
      }

      if (headerEndIndex === -1) break; // ヘッダー終端がまだ揃っていない

      const headerBytes = this.buffer.slice(0, headerEndIndex);
      const headerText = new TextDecoder('utf-8').decode(headerBytes);
      const contentLengthMatch = headerText.match(/Content-Length:\s*(\d+)/i);

      if (!contentLengthMatch) {
        // Content-Length が無い雑音ログ（npxメッセージ等）はスキップして捨てる
        this.buffer = this.buffer.slice(headerEndIndex + 4);
        continue;
      }

      const contentLength = parseInt(contentLengthMatch[1], 10);
      const totalPacketLength = headerEndIndex + 4 + contentLength;

      if (this.buffer.length < totalPacketLength) {
        break; // ペイロードのバイト数が足りないので次の受信を待つ
      }

      const bodyBytes = this.buffer.slice(
        headerEndIndex + 4,
        totalPacketLength,
      );
      this.buffer = this.buffer.slice(totalPacketLength);

      const message = new TextDecoder('utf-8').decode(bodyBytes);
      if (this.onmessage) {
        try {
          this.onmessage(message);
        } catch (e) {
          console.error('Error in LSP onmessage handler:', e);
        }
      }
    }
  }
}
