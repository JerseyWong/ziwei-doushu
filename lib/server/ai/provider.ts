export interface AiChunk {
  text: string;
}

export interface AiUsage {
  promptTokens: number;
  /** 含思考，按输出计费 */
  outputTokens: number;
  /** 其中思考部分；未知则缺省 */
  thoughtsTokens?: number;
}

export interface AiStreamInput {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxOutputTokens: number;
  signal: AbortSignal;
}

/** Iterate once; `usage()` is meaningful after iteration completes (zeros if unknown). */
export type AiStream = AsyncIterable<AiChunk> & { usage(): AiUsage };

export interface AiProvider {
  stream(input: AiStreamInput): AiStream;
}

/** The provider refused to generate because of its safety filters. */
export class AiSafetyBlockedError extends Error {
  constructor(message = "AI response blocked by safety filters") {
    super(message);
    this.name = "AiSafetyBlockedError";
  }
}

/** Generation stopped before the reading was complete (e.g. output-token limit); do not save or charge. */
export class AiIncompleteError extends Error {
  constructor(message = "AI response was cut short") {
    super(message);
    this.name = "AiIncompleteError";
  }
}

export function abortError(): DOMException {
  return new DOMException("The operation was aborted.", "AbortError");
}
