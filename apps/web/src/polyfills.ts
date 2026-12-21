// The Stellar SDK and some wallet modules expect Node's `Buffer` global.
// Imported first by main.tsx, before any module that needs it.
import { Buffer } from "buffer";

const scope = globalThis as typeof globalThis & { Buffer?: typeof Buffer };
scope.Buffer ??= Buffer;
