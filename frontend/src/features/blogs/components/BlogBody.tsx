/**
 * An article section's text. Written as plain text in the admin panel: a blank line starts a
 * new paragraph, and lines starting with "- ", "* " or "• " form a bullet list.
 */
export function BlogBody({ text }: { text: string }) {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-slate-700">
      {blocks.flatMap((block, i) => renderBlock(block, i))}
    </div>
  );
}

const BULLET = /^\s*(?:[-*•])\s+/;

/** A block may mix a lead-in line with bullets below it: each run becomes a <p> or a <ul>. */
function renderBlock(block: string, key: number) {
  const runs: Array<{ list: boolean; lines: string[] }> = [];
  for (const line of block.split('\n')) {
    const list = BULLET.test(line);
    const last = runs.at(-1);
    if (last && last.list === list) last.lines.push(list ? line.replace(BULLET, '') : line);
    else runs.push({ list, lines: [list ? line.replace(BULLET, '') : line] });
  }
  return runs.map((run, j) =>
    run.list ? (
      <ul key={`${key}-${j}`} className="list-disc space-y-1.5 pl-5 marker:text-amber-500">
        {run.lines.map((line, k) => (
          <li key={k}>{line}</li>
        ))}
      </ul>
    ) : (
      <p key={`${key}-${j}`} className="whitespace-pre-line">
        {run.lines.join('\n')}
      </p>
    ),
  );
}
