import { CATEGORIES } from '../public/categories.js';
import { AppError, validateMemo } from './core.js';

export function validatePost(body) {
  const memo = validateMemo(body);
  const category = typeof body.category === 'string' && body.category.trim() ? body.category.trim() : 'General';
  if (!CATEGORIES.includes(category)) throw new AppError(400, '지원하지 않는 분류입니다.');
  const format = body.format === 'plain' ? 'plain' : 'markdown';
  return { ...memo, category, format, bytes: memo.bytes };
}

export function validateFile(body) {
  if (typeof body?.name !== 'string' || !body.name.trim() || body.name.length > 240) throw new AppError(400, '파일 이름을 확인해 주세요.');
  if (typeof body.data !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.data)) throw new AppError(400, '파일 데이터가 올바르지 않습니다.');
  const bytes = Buffer.from(body.data, 'base64').length;
  if (!bytes || bytes > 2 * 1024 * 1024) throw new AppError(413, '파일당 최대 2 MB까지 첨부할 수 있습니다.');
  // Only these types may render inline; all other formats are downloads.
  const supplied = String(body.type || '').toLowerCase();
  const type = ['image/png','image/jpeg','image/gif','image/webp','application/pdf','audio/mpeg','audio/wav','audio/ogg','video/mp4','video/webm'].includes(supplied) ? supplied : 'application/octet-stream';
  return { name: body.name.trim(), data: body.data, bytes, type };
}
