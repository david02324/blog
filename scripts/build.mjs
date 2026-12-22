// Builds the site in dist/ from content/. Needs no network access.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import hljs from "highlight.js";
import MarkdownIt from "markdown-it";
import { IMAGES_DIR, parsePost, POSTS_DIR, ROOT } from "./lib.mjs";

const SITE = {
  url: "https://blog.jangdaw.it",
  title: "David's tech blog",
  tagline: "개발하며 배우는 것들을 기록합니다",
  author: "장다윗",
  resume: "https://jangdaw.it",
  github: "https://github.com/david02324",
};
const DIST = path.join(ROOT, "dist");

// Browsers keep the stylesheet for hours. Its address changes whenever its
// contents do, so a new design shows up on the next page load.
const STYLE_VERSION = createHash("sha1").update(readFileSync(path.join(ROOT, "src", "style.css"))).digest("hex").slice(0, 10);

const escapeHtml = (text) =>
  String(text).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]);

// ---------------------------------------------------------------- markdown

const markdown = new MarkdownIt({
  html: true, // posts are written by the blog owner only (see sync.mjs)
  linkify: true,
  highlight(code, language) {
    if (language && hljs.getLanguage(language)) {
      return hljs.highlight(code, { language, ignoreIllegals: true }).value;
    }
    return ""; // markdown-it escapes the code itself
  },
});

// Like GitHub, only turn full URLs into links. Otherwise names such as "fly.io"
// in running text become links on their own.
markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

// The page title is the only <h1>. A post that uses "# heading" in its body gets
// every heading moved one level down, so the outline stays correct.
markdown.core.ruler.push("demote_headings", (state) => {
  const headings = state.tokens.filter((token) => token.type === "heading_open" || token.type === "heading_close");
  if (!headings.some((token) => token.tag === "h1")) return;
  for (const token of headings) token.tag = `h${Math.min(6, Number(token.tag[1]) + 1)}`;
});

// Headings get an id so a section can be linked to.
markdown.core.ruler.push("heading_ids", (state) => {
  const used = new Map();
  state.tokens.forEach((token, index) => {
    if (token.type !== "heading_open") return;
    const text = state.tokens[index + 1].children
      .filter((child) => child.type === "text" || child.type === "code_inline")
      .map((child) => child.content)
      .join("");
    const base = text.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "section";
    const count = used.get(base) || 0;
    used.set(base, count + 1);
    token.attrSet("id", count ? `${base}-${count + 1}` : base);
  });
});

const renderImage = markdown.renderer.rules.image;
markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  tokens[index].attrSet("loading", "lazy");
  tokens[index].attrSet("decoding", "async");
  return renderImage(tokens, index, options, env, self);
};

// ------------------------------------------------------------------- dates

const dateParts = (date) => {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
};
const longDate = (date) => {
  const { year, month, day } = dateParts(date);
  return `${year}년 ${month}월 ${day}일`;
};
const shortDate = (date) => {
  const { month, day } = dateParts(date);
  return `${month}월 ${day}일`;
};

// ------------------------------------------------------------------- pages

const tagHref = (tag) => `/tags/${encodeURIComponent(tag)}/`;
const postHref = (post) => `/posts/${encodeURIComponent(post.slug)}/`;

function layout({ title, description, pathname, body, type = "website", head = "" }) {
  const fullTitle = title ? `${title} | ${SITE.title}` : SITE.title;
  const url = SITE.url + pathname;
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${escapeHtml(description)}" />
<meta name="author" content="${escapeHtml(SITE.author)}" />
<link rel="canonical" href="${escapeHtml(url)}" />
<meta property="og:title" content="${escapeHtml(title || SITE.title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
<meta property="og:type" content="${type}" />
<meta property="og:url" content="${escapeHtml(url)}" />
<meta property="og:site_name" content="${escapeHtml(SITE.title)}" />
<meta property="og:locale" content="ko_KR" />
<meta name="twitter:card" content="summary" />
<link rel="alternate" type="application/atom+xml" title="${escapeHtml(SITE.title)}" href="/feed.xml" />
<link rel="icon" href="/favicon.svg" type="image/svg+xml" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Gowun+Batang:wght@400;700&family=Nanum+Gothic+Coding:wght@400;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/style.css?v=${STYLE_VERSION}" />
${head}</head>
<body>
<a class="skip" href="#content">본문으로 건너뛰기</a>
<header class="masthead">
  <a class="masthead__title" href="/">${escapeHtml(SITE.title)}</a>
  <nav class="masthead__nav" aria-label="사이트">
    <a href="/"${pathname === "/" ? ' aria-current="page"' : ""}>글</a>
    <a href="/tags/"${pathname.startsWith("/tags/") ? ' aria-current="page"' : ""}>태그</a>
    <a href="${SITE.resume}">이력서</a>
  </nav>
</header>
<main id="content">
${body}
</main>
<footer class="colophon">
  <span>${escapeHtml(SITE.author)}</span>
  <a href="${SITE.github}">GitHub</a>
  <a href="/feed.xml">RSS</a>
</footer>
</body>
</html>
`;
}

const tagList = (tags) =>
  tags.length
    ? `<ul class="tags">${tags.map((tag) => `<li><a href="${tagHref(tag)}">#${escapeHtml(tag)}</a></li>`).join("")}</ul>`
    : "";

// The post list is set like a book's table of contents: title, leader dots, date.
function contents(posts) {
  const years = new Map();
  for (const post of posts) {
    const { year } = dateParts(post.date);
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(post);
  }
  return [...years]
    .map(
      ([year, list]) => `<section class="year" aria-labelledby="y${year}">
  <h2 class="year__label" id="y${year}">${year}</h2>
  <ol class="toc">
${list
  .map(
    (post) => `    <li class="toc__item">
      <div class="toc__line">
        <a class="toc__title" href="${postHref(post)}">${escapeHtml(post.title)}</a>
        <span class="toc__dots" aria-hidden="true"></span>
        <time class="toc__date" datetime="${post.date}">${shortDate(post.date)}</time>
      </div>
      ${tagList(post.tags)}
    </li>`,
  )
  .join("\n")}
  </ol>
</section>`,
    )
    .join("\n");
}

function homePage(posts) {
  const body = `<h1 class="intro">${escapeHtml(SITE.tagline)}</h1>
${posts.length ? contents(posts) : '<p class="empty">아직 올라온 글이 없습니다.</p>'}`;
  return layout({ title: "", description: SITE.tagline, pathname: "/", body });
}

function postPage(post, newer, older) {
  const neighbor = (label, other) =>
    other ? `<a class="turn__link" href="${postHref(other)}"><span class="turn__label">${label}</span>${escapeHtml(other.title)}</a>` : "<span></span>";
  const body = `<article class="post">
  <header class="post__head">
    <h1 class="post__title">${escapeHtml(post.title)}</h1>
    <div class="post__meta">
      <time datetime="${post.date}">${longDate(post.date)}</time>
      ${tagList(post.tags)}
    </div>
  </header>
  <div class="prose">
${post.html}
  </div>
</article>
<nav class="turn" aria-label="다른 글">
  ${neighbor("이전 글", older)}
  ${neighbor("다음 글", newer)}
</nav>`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    datePublished: post.date,
    description: post.description,
    keywords: post.tags.join(", "),
    inLanguage: "ko",
    url: SITE.url + postHref(post),
    author: { "@type": "Person", name: SITE.author, url: SITE.resume },
  };
  return layout({
    title: post.title,
    description: post.description,
    pathname: postHref(post),
    type: "article",
    body,
    head: `<meta property="article:published_time" content="${post.date}" />
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>
`,
  });
}

function tagsPage(tags) {
  const body = `<h1 class="page-title">태그</h1>
${
  tags.size
    ? `<ul class="tag-index">
${[...tags]
  .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
  .map(([tag, list]) => `  <li><a href="${tagHref(tag)}">#${escapeHtml(tag)}</a><span class="tag-index__count">${list.length}</span></li>`)
  .join("\n")}
</ul>`
    : '<p class="empty">아직 태그가 없습니다.</p>'
}`;
  return layout({ title: "태그", description: "태그별로 글을 모아 봅니다.", pathname: "/tags/", body });
}

function tagPage(tag, posts) {
  const body = `<h1 class="page-title">#${escapeHtml(tag)}</h1>
<p class="page-note">이 태그가 붙은 글은 ${posts.length}편입니다. <a href="/tags/">모든 태그 보기</a></p>
${contents(posts)}`;
  return layout({ title: `#${tag}`, description: `#${tag} 태그가 붙은 글 ${posts.length}편`, pathname: tagHref(tag), body });
}

function notFoundPage(posts) {
  const body = `<h1 class="page-title">이 주소에는 글이 없습니다</h1>
<p class="page-note">주소가 바뀌었거나 글이 내려갔을 수 있습니다. 아래 목록에서 찾아보세요.</p>
${contents(posts)}`;
  return layout({ title: "찾을 수 없는 페이지", description: "이 주소에는 글이 없습니다.", pathname: "/404.html", body });
}

function feed(posts) {
  const updated = posts[0] ? `${posts[0].date}T00:00:00+09:00` : new Date().toISOString();
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="ko">
  <title>${escapeHtml(SITE.title)}</title>
  <subtitle>${escapeHtml(SITE.tagline)}</subtitle>
  <link href="${SITE.url}/" />
  <link rel="self" href="${SITE.url}/feed.xml" />
  <id>${SITE.url}/</id>
  <updated>${updated}</updated>
  <author><name>${escapeHtml(SITE.author)}</name></author>
${posts
  .slice(0, 20)
  .map(
    (post) => `  <entry>
    <title>${escapeHtml(post.title)}</title>
    <link href="${SITE.url}${postHref(post)}" />
    <id>${SITE.url}${postHref(post)}</id>
    <published>${post.date}T00:00:00+09:00</published>
    <updated>${post.date}T00:00:00+09:00</updated>
    <summary>${escapeHtml(post.description)}</summary>
${post.tags.map((tag) => `    <category term="${escapeHtml(tag)}" />`).join("\n")}
    <content type="html">${escapeHtml(post.html.replace(/(src|href)="\//g, `$1="${SITE.url}/`))}</content>
  </entry>`,
  )
  .join("\n")}
</feed>
`;
}

function sitemap(posts, tags) {
  const urls = ["/", "/tags/", ...posts.map(postHref), ...[...tags.keys()].map(tagHref)];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${SITE.url}${url}</loc></url>`).join("\n")}
</urlset>
`;
}

// ------------------------------------------------------------------- build

async function loadPosts() {
  const files = (await readdir(POSTS_DIR).catch(() => [])).filter((file) => file.endsWith(".md"));
  const posts = [];
  for (const file of files) {
    const { meta, body } = parsePost(await readFile(path.join(POSTS_DIR, file), "utf8"));
    if (!meta.title || !/^\d{4}-\d{2}-\d{2}$/.test(meta.date || "")) {
      throw new Error(`content/posts/${file} needs a title and a date like 2024-06-01`);
    }
    const html = markdown.render(body);
    const plain = html.replace(/<pre[\s\S]*?<\/pre>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    posts.push({
      slug: file.slice(0, -3),
      title: meta.title,
      date: meta.date,
      tags: meta.tags || [],
      description: meta.description || (plain.length > 140 ? `${plain.slice(0, 140)}…` : plain),
      html,
    });
  }
  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

async function write(file, text) {
  const target = path.join(DIST, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, text);
}

async function main() {
  const posts = await loadPosts();
  const tags = new Map();
  for (const post of posts) {
    for (const tag of post.tags) tags.set(tag, [...(tags.get(tag) || []), post]);
  }

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  await cp(path.join(ROOT, "static"), DIST, { recursive: true });
  await cp(path.join(ROOT, "src", "style.css"), path.join(DIST, "style.css"));
  await cp(IMAGES_DIR, path.join(DIST, "images"), { recursive: true }).catch(() => {});

  await write("index.html", homePage(posts));
  await write("404.html", notFoundPage(posts));
  await write("tags/index.html", tagsPage(tags));
  for (const [tag, list] of tags) await write(`tags/${tag}/index.html`, tagPage(tag, list));
  for (const [index, post] of posts.entries()) {
    await write(`posts/${post.slug}/index.html`, postPage(post, posts[index - 1], posts[index + 1]));
  }
  await write("feed.xml", feed(posts));
  await write("sitemap.xml", sitemap(posts, tags));
  console.log(`built ${posts.length} posts and ${tags.size} tags into dist/`);
}

main().catch((error) => {
  console.error(`build: ${error.message}`);
  process.exit(1);
});
