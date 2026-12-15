import { Fragment } from "react";

interface HighlightTextProps {
  text: string;
  query: string;
}

export function HighlightText({ text, query }: HighlightTextProps) {
  const term = query.trim();
  if (!term) {
    return <>{text}</>;
  }

  const lowerText = text.toLowerCase();
  const lowerTerm = term.toLowerCase();
  const parts: Array<{ value: string; match: boolean }> = [];

  let cursor = 0;
  let idx = lowerText.indexOf(lowerTerm, cursor);

  while (idx !== -1) {
    if (idx > cursor) {
      parts.push({ value: text.slice(cursor, idx), match: false });
    }
    parts.push({
      value: text.slice(idx, idx + term.length),
      match: true,
    });
    cursor = idx + term.length;
    idx = lowerText.indexOf(lowerTerm, cursor);
  }

  if (cursor < text.length) {
    parts.push({ value: text.slice(cursor), match: false });
  }

  return (
    <>
      {parts.map((part, index) =>
        part.match ? (
          <mark
            key={index}
            className="rounded-xs bg-[#D8EFE5] px-0.5 text-[#0B3F30]"
          >
            {part.value}
          </mark>
        ) : (
          <Fragment key={index}>{part.value}</Fragment>
        )
      )}
    </>
  );
}
