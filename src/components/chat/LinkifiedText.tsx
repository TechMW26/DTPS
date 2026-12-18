import { Fragment } from 'react';

// Chat text with web links made tappable (payment links, forms, articles).
// Only http(s) links become links; everything else stays plain text.
const LINK = /(https?:\/\/[^\s<>"']+)/gi;
const TRAILING = /[.,!?;:)\]]+$/;

export function splitLinks(text: string): Array<{ text: string; href?: string }> {
  const parts: Array<{ text: string; href?: string }> = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const start = match.index ?? 0;
    let url = match[0];
    const tail = url.match(TRAILING)?.[0] || '';
    if (tail) url = url.slice(0, -tail.length);
    if (start > last) parts.push({ text: text.slice(last, start) });
    let href: string | undefined;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') href = parsed.toString();
    } catch {
      href = undefined;
    }
    parts.push(href ? { text: url, href } : { text: url });
    last = start + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

export function LinkifiedText({ text }: { text?: string | null }) {
  const value = String(text || '');
  return (
    <>
      {splitLinks(value).map((part, index) =>
        part.href ? (
          <a
            key={index}
            href={part.href}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 break-all font-medium"
            onClick={(event) => event.stopPropagation()}
          >
            {part.text}
          </a>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}
