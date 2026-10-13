// HTML을 해석하지 않고 http(s) 주소만 링크로 바꿉니다.
export function linkSegments(text) {
  const parts = [];
  const pattern = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    const raw = match[0].replace(/[.,!?;:。。，！？」』]+$/u, '');
    let candidate = raw;
    while (candidate.endsWith(')') && (candidate.match(/\)/g) || []).length > (candidate.match(/\(/g) || []).length) candidate = candidate.slice(0, -1);
    if (!candidate) continue;
    const href = /^www\./i.test(candidate) ? `https://${candidate}` : candidate;
    try { if (!['http:', 'https:'].includes(new URL(href).protocol)) continue; } catch { continue; }
    if (match.index > start) parts.push({ text: text.slice(start, match.index) });
    parts.push({ text: candidate, href });
    start = match.index + candidate.length;
  }
  if (start < text.length) parts.push({ text: text.slice(start) });
  return parts;
}
