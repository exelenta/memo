import { marked } from './vendor/marked.js';
import DOMPurify from './vendor/purify.js';
import { linkSegments } from './links.js';
export function renderContent(element, content, format = 'markdown') {
  element.classList.toggle('plain-text', format === 'plain');
  if (format === 'plain') {
    element.replaceChildren(...linkSegments(content).map(part => {
      if (!part.href) return document.createTextNode(part.text);
      const a = document.createElement('a'); a.href = part.href; a.textContent = part.text;
      a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
    })); return;
  }
  element.innerHTML = DOMPurify.sanitize(marked.parse(content, {gfm:true, breaks:false}), {
    USE_PROFILES:{html:true}, FORBID_TAGS:['style','form','input','button','iframe','object','embed','video','audio'],
    FORBID_ATTR:['style','srcset','id','name']
  });
  for (const a of element.querySelectorAll('a')) { a.target='_blank'; a.rel='noopener noreferrer'; }
  // External embedded images require an explicit click; reading a post does not contact third parties.
  for (const img of element.querySelectorAll('img')) {
    const raw = img.getAttribute('src') || '';
    if (!raw.startsWith('data:image/') && !raw.startsWith('blob:') && !raw.startsWith('/')) {
      const link = document.createElement('a'); link.textContent = img.alt || '외부 이미지 열기 ↗';
      if (/^https?:\/\//i.test(raw)) {link.href=raw;link.target='_blank';link.rel='noopener noreferrer';}
      img.replaceWith(link);
    } else { img.loading = 'lazy'; }
  }
}