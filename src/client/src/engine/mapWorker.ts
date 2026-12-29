import { generateMap } from "./generateMap";
import type { GenerationParams } from "./types";

// Generating takes a second or two, so it runs here instead of freezing the page.
self.onmessage = ({ data }: MessageEvent<GenerationParams>) => {
  self.postMessage(generateMap(data));
};
