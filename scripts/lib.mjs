// Shared helpers for the post files in content/posts.
//
// A post file is Markdown with a small header. Every header value is JSON, so
// titles may contain colons and quotes without any escaping rules to remember:
//
//   ---
//   title: "Go 스케줄러 GMP 모델에 대해"
//   date: "2024-06-01"
//   tags: ["golang", "runtime"]
//   ---

import { fileURLToPath } from "node:url";
import path from "node:path";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const POSTS_DIR = path.join(ROOT, "content", "posts");
export const IMAGES_DIR = path.join(ROOT, "content", "images");

export function parsePost(text) {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!match) throw new Error("post file has no header");
  const meta = {};
  for (const line of match[1].split("\n")) {
    if (!line.trim()) continue;
    const at = line.indexOf(":");
    meta[line.slice(0, at).trim()] = JSON.parse(line.slice(at + 1));
  }
  return { meta, body: text.slice(match[0].length) };
}

export function formatPost(meta, body) {
  const header = Object.entries(meta)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join("\n");
  return `---\n${header}\n---\n\n${body.trim()}\n`;
}
