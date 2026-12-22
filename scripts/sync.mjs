// Copies published posts from GitHub issues into content/.
//
// A post is an open issue in this repository that carries the "post" label and
// was written by the repository owner. Its other labels become the post's tags.
// Images dragged into the issue editor are downloaded into content/images so the
// site never depends on GitHub's attachment URLs.
//
// Optional settings go in an HTML comment at the top of the issue body, which
// GitHub does not show:
//
//   <!--
//   slug: go-scheduler-internals
//   date: 2024-06-01
//   description: 한 줄 요약
//   -->
//
// Without them the address is /posts/<issue number>/ and the date is the day the
// issue was opened.

import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { formatPost, IMAGES_DIR, parsePost, POSTS_DIR } from "./lib.mjs";

const REPO = process.env.GITHUB_REPOSITORY || "david02324/blog";
const TOKEN = process.env.GITHUB_TOKEN;
const OWNER = REPO.split("/")[0];
const POST_LABEL = "post";
const SITE = "https://blog.jangdaw.it";

if (!TOKEN) {
  console.error("sync: set GITHUB_TOKEN (locally: GITHUB_TOKEN=$(gh auth token) npm run sync)");
  process.exit(1);
}

const API_HEADERS = {
  Authorization: `Bearer ${TOKEN}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
};

async function fetchPublishedIssues() {
  const issues = [];
  for (let page = 1; ; page++) {
    const url = `https://api.github.com/repos/${REPO}/issues?state=open&labels=${POST_LABEL}&per_page=100&page=${page}`;
    const response = await fetch(url, { headers: API_HEADERS });
    if (!response.ok) throw new Error(`GitHub API ${response.status}: ${await response.text()}`);
    const batch = await response.json();
    issues.push(...batch);
    if (batch.length < 100) break;
  }
  // The issues API also lists pull requests. Anyone may open an issue in a public
  // repository, so only the owner's count as posts.
  return issues.filter((issue) => !issue.pull_request && issue.user.login === OWNER);
}

function readSettings(body) {
  const match = /^\s*<!--([\s\S]*?)-->\s*/.exec(body);
  if (!match) return { settings: {}, markdown: body };
  const settings = {};
  for (const line of match[1].split("\n")) {
    const at = line.indexOf(":");
    if (at > 0) settings[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
  }
  return { settings, markdown: body.slice(match[0].length) };
}

const seoulDate = (iso) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date(iso));

const ATTACHMENT = /https:\/\/(?:github\.com\/user-attachments\/assets\/|(?:private-)?user-images\.githubusercontent\.com\/)[^\s)"'<>]+/g;
const EXTENSIONS = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif",
  "image/webp": "webp", "image/svg+xml": "svg", "image/avif": "avif",
};

async function download(url) {
  // GitHub answers with a redirect to signed storage. The token must go to GitHub
  // only: the storage host rejects a request that carries it.
  let response = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` }, redirect: "manual" });
  if (response.status >= 300 && response.status < 400) {
    response = await fetch(response.headers.get("location"));
  }
  if (!response.ok) throw new Error(`could not download ${url} (${response.status})`);
  const type = (response.headers.get("content-type") || "").split(";")[0];
  const extension = EXTENSIONS[type];
  if (!extension) throw new Error(`${url} is not an image (${type || "unknown type"})`);
  return { bytes: Buffer.from(await response.arrayBuffer()), extension };
}

async function localizeImages(markdown, slug) {
  const urls = [...new Set(markdown.match(ATTACHMENT) || [])];
  for (const url of urls) {
    const dir = path.join(IMAGES_DIR, slug);
    await mkdir(dir, { recursive: true });
    const name = createHash("sha1").update(url).digest("hex").slice(0, 12);
    const saved = (await readdir(dir)).find((file) => file.startsWith(name + "."));
    let file = saved;
    if (!file) {
      const { bytes, extension } = await download(url);
      file = `${name}.${extension}`;
      await writeFile(path.join(dir, file), bytes);
      console.log(`  saved image ${slug}/${file}`);
    }
    markdown = markdown.split(url).join(`/images/${slug}/${file}`);
  }
  // Images already served by this site are written with the full address so they
  // also show up in the issue on GitHub. On the site they are local files.
  return markdown.split(`${SITE}/images/`).join("/images/");
}

async function main() {
  await mkdir(POSTS_DIR, { recursive: true });
  const issues = await fetchPublishedIssues();
  const written = new Set();
  const slugs = new Map();

  for (const issue of issues) {
    const { settings, markdown } = readSettings(issue.body || "");
    const slug = (settings.slug || String(issue.number)).replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "");
    if (slugs.has(slug)) {
      throw new Error(`issues #${slugs.get(slug)} and #${issue.number} both use the address /posts/${slug}/`);
    }
    slugs.set(slug, issue.number);

    const meta = {
      title: issue.title.trim(),
      date: settings.date || seoulDate(issue.created_at),
      tags: issue.labels.map((label) => label.name).filter((name) => name !== POST_LABEL),
      description: settings.description,
      issue: issue.number,
    };
    const body = await localizeImages(markdown, slug);
    const file = `${slug}.md`;
    await writeFile(path.join(POSTS_DIR, file), formatPost(meta, body));
    written.add(file);
    console.log(`#${issue.number} -> content/posts/${file}`);
  }

  // A post that came from an issue disappears when the issue is closed or loses
  // the label. Files written by hand (no issue number) are left alone, and so are
  // images, which cannot always be downloaded again.
  for (const file of await readdir(POSTS_DIR)) {
    if (!file.endsWith(".md") || written.has(file)) continue;
    const { meta } = parsePost(await readFile(path.join(POSTS_DIR, file), "utf8"));
    if (meta.issue) {
      await rm(path.join(POSTS_DIR, file));
      console.log(`removed content/posts/${file} (issue #${meta.issue} is no longer published)`);
    }
  }
}

main().catch((error) => {
  console.error(`sync: ${error.message}`);
  process.exit(1);
});
