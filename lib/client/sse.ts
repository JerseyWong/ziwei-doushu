// 读取后端 SSE：每段 data: {"delta":{"text":"…"}}，结束 data: [DONE]，
// 中途失败 data: {"error":"interrupted"}。处理一行跨两个数据块与 \r\n。
export async function readSse(
  body: ReadableStream<Uint8Array>,
  onText: (t: string) => void,
): Promise<'done' | 'interrupted'> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = '';

  // 返回 null 表示继续读
  const handleLine = (rawLine: string): 'done' | 'interrupted' | null => {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    if (!line.startsWith('data: ')) return null;
    const data = line.slice(6);
    if (data === '[DONE]') return 'done';
    try {
      const parsed = JSON.parse(data);
      if (parsed?.error) return 'interrupted';
      const text = parsed?.delta?.text;
      if (typeof text === 'string' && text) onText(text);
    } catch { /* 跳过无法解析的行 */ }
    return null;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const l of lines) {
        const r = handleLine(l);
        if (r) { await reader.cancel().catch(() => {}); return r; }
      }
    }
    pending += decoder.decode();
    if (pending) {
      const r = handleLine(pending);
      if (r) return r;
    }
  } catch {
    return 'interrupted';
  }
  // 流在没有 [DONE] 时结束，视为中断
  return 'interrupted';
}
