import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fetchFeedXml,
  FeedFetchError,
  FeedParseError,
  parseFeed,
  stripHtml,
} from "../scripts/lib/rss";

const RSS_SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Example Security Feed</title>
    <link>https://example.com/</link>
    <item>
      <title><![CDATA[Critical Zero-Day Exploited in the Wild | Example]]></title>
      <link>https://example.com/news/zero-day?utm_source=rss</link>
      <pubDate>Tue, 22 Dec 2026 18:30:00 +0000</pubDate>
      <description><![CDATA[<p>Attackers are exploiting a <b>critical</b> flaw.</p>]]></description>
      <content:encoded><![CDATA[Full content ignored when description exists]]></content:encoded>
    </item>
    <item>
      <title>Second story with entities &amp; more</title>
      <guid isPermaLink="true">https://example.com/news/second</guid>
      <dc:date>2026-12-21T10:00:00Z</dc:date>
      <description>Plain &amp; simple &lt;b&gt;summary&lt;/b&gt;.</description>
    </item>
    <item>
      <title>Item without link is skipped</title>
      <description>No URL here.</description>
    </item>
    <item>
      <title>   </title>
      <link>https://example.com/empty-title</link>
    </item>
  </channel>
</rss>`;

const ATOM_SAMPLE = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Atom Security Notes</title>
  <link href="https://atom.example/" rel="alternate"/>
  <entry>
    <title>Atom entry about a patched flaw</title>
    <link rel="self" href="https://atom.example/feed/1"/>
    <link rel="alternate" type="text/html" href="/posts/patched-flaw"/>
    <published>2026-12-20T08:15:00+01:00</published>
    <updated>2026-12-20T09:00:00+01:00</updated>
    <summary type="html">&lt;p&gt;Short &lt;em&gt;summary&lt;/em&gt;.&lt;/p&gt;</summary>
  </entry>
  <entry>
    <title>Entry without date</title>
    <link href="https://atom.example/posts/no-date"/>
  </entry>
</feed>`;

const RDF_SAMPLE = `<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">
  <channel rdf:about="https://rdf.example/">
    <title>RDF Feed</title>
  </channel>
  <item rdf:about="https://rdf.example/one">
    <title>RDF item title</title>
    <link>https://rdf.example/one</link>
    <dc:date xmlns:dc="http://purl.org/dc/elements/1.1/">2026-12-19T12:00:00Z</dc:date>
    <description>RDF summary</description>
  </item>
</rdf:RDF>`;

describe("parseFeed", () => {
  it("parsea RSS 2.0 con CDATA, entidades, HTML y guid de respaldo", () => {
    const feed = parseFeed(RSS_SAMPLE, "https://example.com/feed.xml");
    assert.equal(feed.feedTitle, "Example Security Feed");
    assert.equal(feed.items.length, 2);

    const [first, second] = feed.items;
    assert.equal(first.title, "Critical Zero-Day Exploited in the Wild | Example");
    assert.equal(first.url, "https://example.com/news/zero-day?utm_source=rss");
    assert.equal(first.publishedAt, "2026-12-22T18:30:00.000Z");
    assert.equal(first.summary, "Attackers are exploiting a critical flaw.");

    assert.equal(second.title, "Second story with entities & more");
    assert.equal(second.url, "https://example.com/news/second");
    assert.equal(second.publishedAt, "2026-12-21T10:00:00.000Z");
    assert.equal(second.summary, "Plain & simple summary.");
  });

  it("parsea Atom, prioriza el enlace alternate y resuelve URLs relativas", () => {
    const feed = parseFeed(ATOM_SAMPLE, "https://atom.example/feed.xml");
    assert.equal(feed.feedTitle, "Atom Security Notes");
    assert.equal(feed.items.length, 2);
    assert.equal(feed.items[0].url, "https://atom.example/posts/patched-flaw");
    assert.equal(feed.items[0].publishedAt, "2026-12-20T07:15:00.000Z");
    assert.equal(feed.items[0].summary, "Short summary.");
    assert.equal(feed.items[1].url, "https://atom.example/posts/no-date");
    assert.equal(feed.items[1].publishedAt, null);
  });

  it("parsea RSS 1.0 (RDF)", () => {
    const feed = parseFeed(RDF_SAMPLE);
    assert.equal(feed.feedTitle, "RDF Feed");
    assert.equal(feed.items.length, 1);
    assert.equal(feed.items[0].url, "https://rdf.example/one");
    assert.equal(feed.items[0].publishedAt, "2026-12-19T12:00:00.000Z");
  });

  it("rechaza XML mal formado, documentos que no son feed y respuestas vacías", () => {
    assert.throws(() => parseFeed("<rss><channel><item>"), FeedParseError);
    assert.throws(() => parseFeed("<html><body>No soy un feed</body></html>"), FeedParseError);
    assert.throws(() => parseFeed("   "), FeedParseError);
  });

  it("ignora enlaces con esquemas no http(s)", () => {
    const xml = `<rss version="2.0"><channel><title>X</title><item><title>Malicious link item</title><link>javascript:alert(1)</link></item></channel></rss>`;
    const feed = parseFeed(xml);
    assert.equal(feed.items.length, 0);
  });
});

describe("stripHtml", () => {
  it("elimina etiquetas, scripts y decodifica entidades numéricas y con nombre", () => {
    assert.equal(
      stripHtml("<p>Hola&nbsp;<strong>mundo</strong>&#8217;s &#x2014; <script>alert(1)</script>fin</p>"),
      "Hola mundo’s — fin",
    );
  });
});

describe("fetchFeedXml", () => {
  it("reintenta ante 503 y errores de red, y devuelve el XML al recuperarse", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const fakeFetch = (async () => {
      calls += 1;
      if (calls === 1) throw new TypeError("fetch failed");
      if (calls === 2) return new Response("Service Unavailable", { status: 503, statusText: "Service Unavailable" });
      return new Response("<rss version='2.0'><channel><title>OK</title></channel></rss>", { status: 200 });
    }) as typeof fetch;

    const xml = await fetchFeedXml("https://example.com/feed", {
      timeoutMs: 1000,
      retries: 2,
      fetchImpl: fakeFetch,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      retryDelayMs: 10,
    });

    assert.match(xml, /<title>OK<\/title>/);
    assert.equal(calls, 3);
    assert.deepEqual(sleeps, [10, 20]);
  });

  it("no reintenta errores 4xx no transitorios", async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls += 1;
      return new Response("Forbidden", { status: 403, statusText: "Forbidden" });
    }) as typeof fetch;

    await assert.rejects(
      fetchFeedXml("https://example.com/feed", {
        timeoutMs: 1000,
        retries: 3,
        fetchImpl: fakeFetch,
        sleep: async () => undefined,
      }),
      (error: unknown) => error instanceof FeedFetchError && error.status === 403 && error.retryable === false,
    );
    assert.equal(calls, 1);
  });

  it("rechaza respuestas vacías y reintenta", async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls += 1;
      return new Response(calls === 1 ? "" : "<rss version='2.0'><channel><title>Recovered</title></channel></rss>", {
        status: 200,
      });
    }) as typeof fetch;

    const xml = await fetchFeedXml("https://example.com/feed", {
      timeoutMs: 1000,
      retries: 1,
      fetchImpl: fakeFetch,
      sleep: async () => undefined,
    });
    assert.match(xml, /Recovered/);
    assert.equal(calls, 2);
  });
});
