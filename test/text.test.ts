import { describe, it, expect } from "vitest";
import { decodeEntities, stripHtml, stripTags } from "@/lib/integrations/text";

describe("decodeEntities", () => {
  it("decodes named, numeric and hex references", () => {
    expect(decodeEntities("a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;&nbsp;f")).toBe(
      "a & b <c> \"d\" 'e' f",
    );
    expect(decodeEntities("it&#39;s &#x27;x&#x27; &#X2F;")).toBe("it's 'x' /");
  });

  it("decodes each reference once (no double unescape)", () => {
    expect(decodeEntities("&amp;lt;script&amp;gt;")).toBe("&lt;script&gt;");
    expect(decodeEntities("&amp;#60;")).toBe("&#60;");
    expect(decodeEntities("&amp;amp;")).toBe("&amp;");
  });

  it("leaves unknown or upper-case named entities alone", () => {
    expect(decodeEntities("&copy; &AMP; & plain")).toBe("&copy; &AMP; & plain");
  });
});

describe("stripTags", () => {
  it("matches a single strip on ordinary markup", () => {
    expect(stripTags("<p>hello <b>world</b></p>")).toBe("hello world");
  });

  it("strips until stable so split tags cannot reassemble", () => {
    for (const input of ["<scr<b>ipt>alert(1)", "<<b>script>x", "<<script>script>y", "a<b>"]) {
      const out = stripTags(input);
      expect(out).not.toMatch(/<[^>]+>/);
      expect(stripTags(out)).toBe(out);
    }
  });
});

describe("stripHtml", () => {
  it("keeps block breaks and decodes entities", () => {
    expect(stripHtml("<p>One &amp; two</p><p>it&#x27;s &quot;ok&quot;</p>")).toBe(
      'One & two\nit\'s "ok"',
    );
  });

  it("does not turn escaped markup into live tags twice", () => {
    expect(stripHtml("<p>&amp;lt;b&amp;gt;</p>")).toBe("&lt;b&gt;");
  });
});
