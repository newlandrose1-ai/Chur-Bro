import { CheckSquare, Square } from "lucide-react";
import { Fragment, type ReactNode } from "react";

interface SafeMarkdownProps {
  content: string;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key++} className="font-semibold text-[#111815]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key++}
          className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[13px] text-[#111815]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function sanitiseMarkdownInput(raw: string): string {
  // Strip ASCII control characters except tab (\t), LF (\n), and CR (\r).
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
}

export function SafeMarkdown({ content }: SafeMarkdownProps) {
  const lines = sanitiseMarkdownInput(content)
    .replace(/\r\n/g, "\n")
    .split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h2
            key={blockKey++}
            className="mt-5 first:mt-0 text-xl font-bold tracking-tight text-[#111815]"
          >
            {renderInline(text)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3
            key={blockKey++}
            className="mt-5 first:mt-0 text-base font-semibold text-[#111815]"
          >
            {renderInline(text)}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={blockKey++}
            className="mt-4 first:mt-0 text-sm font-semibold text-[#111815]"
          >
            {renderInline(text)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      const hasTaskItems = items.some((item) => /^\[[ xX]\]\s+/.test(item));
      blocks.push(
        <ul
          key={blockKey++}
          className={`my-3 space-y-1.5 text-[15px] leading-relaxed text-[#111815] ${
            hasTaskItems ? "list-none pl-0" : "list-disc pl-5"
          }`}
        >
          {items.map((item, idx) => {
            const taskMatch = item.match(/^\[([ xX])\]\s+(.*)$/);
            if (taskMatch) {
              const checked = taskMatch[1].toLowerCase() === "x";
              return (
                <li key={idx} className="flex items-start gap-2.5">
                  {checked ? (
                    <CheckSquare
                      className="mt-1 h-4 w-4 shrink-0 text-[#0F523E]"
                      aria-hidden="true"
                    />
                  ) : (
                    <Square
                      className="mt-1 h-4 w-4 shrink-0 text-[#525E58]"
                      aria-hidden="true"
                    />
                  )}
                  <span className={checked ? "line-through text-[#525E58]" : ""}>
                    {renderInline(taskMatch[2])}
                  </span>
                </li>
              );
            }
            return <li key={idx}>{renderInline(item)}</li>;
          })}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={blockKey++}
          className="my-3 list-decimal space-y-1.5 pl-5 text-[15px] leading-relaxed text-[#111815]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={blockKey++}
          className="my-3 rounded-xl bg-zinc-50 px-4 py-3 text-[15px] leading-relaxed text-[#525E58]"
        >
          {quoteLines.map((q, idx) => (
            <Fragment key={idx}>
              {idx > 0 && <br />}
              {renderInline(q)}
            </Fragment>
          ))}
        </blockquote>
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("> ")
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }

    blocks.push(
      <p
        key={blockKey++}
        className="my-3 first:mt-0 last:mb-0 text-[15px] leading-relaxed text-[#111815]"
      >
        {renderInline(paragraphLines.join(" "))}
      </p>
    );
  }

  return <div>{blocks}</div>;
}
