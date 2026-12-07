declare module 'gif.js' {
  type GIFFrame = CanvasRenderingContext2D | HTMLCanvasElement | HTMLImageElement;
  type GIFOptions = {
    workers?: number;
    quality?: number;
    workerScript?: string;
    repeat?: number;
    width?: number;
    height?: number;
    dither?: string | boolean;
    background?: string;
  };
  type GIFFrameOptions = { delay?: number; copy?: boolean; dispose?: number };
  class GIF {
    constructor(options?: GIFOptions);
    addFrame(frame: GIFFrame, options?: GIFFrameOptions): void;
    on(event: 'finished', callback: (blob: Blob) => void): this;
    on(event: 'progress', callback: (progress: number) => void): this;
    on(event: 'abort', callback: () => void): this;
    render(): void;
    abort(): void;
  }
  export default GIF;
}
