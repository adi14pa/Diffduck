export interface FileDiff { path: string; patch: string }
const SKIP = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|\.min\.js|\.map|\.png|\.jpg|\.svg|dist\/)/;

export function splitDiff(diff: string): FileDiff[] {
  return diff.split(/^diff --git /m).slice(1).map(chunk => {
    const path = chunk.match(/^a\/(.+?) b\//)?.[1] ?? "unknown";
    return { path, patch: chunk };
  }).filter(f => !SKIP.test(f.path));
}

// Prefix each added/context line with its NEW-file line number so the LLM can cite exact lines.
export function annotate(patch: string): string {
  let line = 0;
  return patch.split("\n").map(l => {
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
    if (h) { line = Number(h[1]); return l; }
    if (l.startsWith("-") || l.startsWith("\\")) return l;
    if (l.startsWith("+") || l.startsWith(" ")) return `${line++}| ${l}`;
    return l;
  }).join("\n");
}

// Group files into batches under a char budget (~4 chars/token). Oversized files are truncated.
export function batch(files: FileDiff[], maxChars = 24000): string[] {
  const out: string[] = []; let cur = "";
  for (const f of files) {
    const text = annotate(f.patch).slice(0, maxChars);
    if (cur.length + text.length > maxChars && cur) { out.push(cur); cur = ""; }
    cur += `\n### FILE: ${f.path}\n${text}\n`;
  }
  if (cur) out.push(cur);
  return out;
}
