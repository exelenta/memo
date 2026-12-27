export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function capacity() {
  const value = Number(process.env.MEMO_STORAGE_LIMIT_MB || 50);
  if (!Number.isFinite(value) || value <= 0 || value > 1_000_000) throw new AppError(503, '저장 한도 설정을 확인해 주세요.');
  return Math.floor(value * 1024 * 1024);
}

export function validateMemo(body) {
  if (typeof body?.title !== 'string' || typeof body?.content !== 'string') throw new AppError(400, '제목과 내용을 입력해 주세요.');
  const title = body.title.trim();
  const content = body.content.trim();
  if (!title || !content) throw new AppError(400, '제목과 내용을 입력해 주세요.');
  if (title.length > 120) throw new AppError(400, '제목은 120자까지 입력할 수 있습니다.');
  if (content.length > 100_000) throw new AppError(400, '내용은 100,000자까지 입력할 수 있습니다.');
  return { title, content, bytes: Buffer.byteLength(title + content, 'utf8') };
}

export function memoId(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new AppError(400, '잘못된 메모 주소입니다.');
  return value;
}

export async function readBody(req, limit = 450_000) {
  if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new AppError(415, 'JSON 요청만 지원합니다.');
  if (req.body !== undefined) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > limit) throw new AppError(413, '입력한 내용이 너무 큽니다.');
    try { return JSON.parse(raw); } catch { throw new AppError(400, '잘못된 JSON입니다.'); }
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new AppError(413, '입력한 내용이 너무 큽니다.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new AppError(400, '잘못된 JSON입니다.'); }
}
