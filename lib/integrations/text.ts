// Shared server-side text helpers for the integration fetchers. These run on
// raw upstream payloads (RSS/Atom XML, Gamma/Lobsters HTML fragments) before
// the data crosses into renderer-facing `FeedItem`s.

const NAMED_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&nbsp;": " ",
};

// Named entities are matched case-sensitively through the lookup above
// (`&AMP;` stays as is); numeric and hex references accept either case.
const ENTITY_RE = /&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi;

/**
 * Decode the handful of named entities plus numeric (`&#NN;`) and hex
 * (`&#xNN;`) character references that show up in RSS/Atom feed text. Shared
 * by the `rss` and `arxiv` parsers (byte-identical in both).
 *
 * Also used by `pypi`. `stackoverflow.ts` keeps a narrower bespoke variant.
 */
export function decodeEntities(s: string): string {
  // One pass over the string: each reference is decoded exactly once, so a
  // literal `&amp;lt;` in the source decodes to the text `&lt;`, never to `<`
  // (sequential `.replace` calls would decode it twice).
  return s.replace(ENTITY_RE, (m, dec?: string, hex?: string, name?: string) => {
    if (dec !== undefined) return String.fromCharCode(Number(dec));
    if (hex !== undefined) return String.fromCharCode(parseInt(hex, 16));
    return NAMED_ENTITIES[`&${name};`] ?? m;
  });
}

/**
 * Remove every `<...>` tag, re-running the strip until nothing changes, so the
 * result never holds a tag even when the input nests or splits them. Gives the
 * same result as one `.replace(/<[^>]+>/g, "")` on ordinary input.
 */
export function stripTags(html: string): string {
  let out = html;
  let prev: string;
  do {
    prev = out;
    out = out.replace(/<[^>]+>/g, "");
  } while (out !== prev);
  return out;
}

/**
 * Strip a sanitised HTML fragment down to plain text, preserving block breaks
 * as newlines and decoding the few entities that survive. Targeted regex strip
 * rather than a full parser — safe because the upstreams (Lobsters story
 * descriptions, Polymarket Gamma market descriptions) only emit a small,
 * well-formed tag set. Shared by `lobsters` and `polymarket` (byte-identical).
 *
 * Tags go through `stripTags` (strip until stable) and entities through
 * `decodeEntities` (single pass), the same helpers `mastodon` and `hackernews`
 * use after their own markup handling.
 */
export function stripHtml(html: string): string {
  const breaks = html.replace(/<\/(p|div|li|br|h[1-6])>/gi, "\n").replace(/<br\s*\/?>/gi, "\n");
  return decodeEntities(stripTags(breaks))
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
