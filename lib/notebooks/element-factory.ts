import type {
  NotebookElement,
  NotebookElementData,
  NotebookElementKind,
} from "@/lib/notebook-elements";

const PAGE_WIDTH = 760;
const PAGE_HEIGHT = 1000;
const ELEMENT_DIMENSIONS: Partial<Record<NotebookElementKind, [number, number]>> = {
  text: [320, 125],
  sticky: [205, 190],
  list: [280, 150],
  "ordered-list": [280, 150],
  table: [360, 210],
  code: [360, 210],
  equation: [320, 110],
};

export type MarkdownElementInput = {
  kind: Extract<NotebookElementKind, "text" | "sticky" | "list" | "ordered-list" | "table" | "code" | "equation">;
  data: NotebookElementData;
};

function overlaps(
  candidate: Pick<NotebookElement, "x" | "y" | "width" | "height">,
  existing: NotebookElement[],
) {
  const gap = 12;
  return existing.some((element) =>
    candidate.x < element.x + element.width + gap &&
    candidate.x + candidate.width + gap > element.x &&
    candidate.y < element.y + element.height + gap &&
    candidate.y + candidate.height + gap > element.y,
  );
}

export function createNotebookElement(
  kind: MarkdownElementInput["kind"],
  data: NotebookElementData,
  existing: NotebookElement[],
  id = crypto.randomUUID(),
): NotebookElement | null {
  const [width, height] = ELEMENT_DIMENSIONS[kind] ?? [320, 125];
  const step = 24;

  for (let y = 48; y <= PAGE_HEIGHT - height; y += step) {
    for (let x = 24; x <= PAGE_WIDTH - width; x += step) {
      const candidate = { x, y, width, height };
      if (!overlaps(candidate, existing)) {
        return {
          id,
          kind,
          ...candidate,
          data,
        };
      }
    }
  }

  return null;
}

function splitTableRow(line: string) {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) =>
    cell.trim().replace(/\\\|/g, "|"),
  );
}

function plainText(markdown: string) {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(\*|_)(.*?)\1/g, "$2")
    .replace(/~~(.*?)~~/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

export function markdownToElementInputs(markdown: string): MarkdownElementInput[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const result: MarkdownElementInput[] = [];
  let paragraph: string[] = [];
  let index = 0;

  const flushParagraph = () => {
    const text = plainText(paragraph.join("\n"));
    if (text) result.push({ kind: "text", data: { text } });
    paragraph = [];
  };

  while (index < lines.length) {
    const line = lines[index];
    const fence = line.match(/^```([\w.+-]*)\s*$/);
    if (fence) {
      flushParagraph();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      result.push({
        kind: "code",
        data: { text: code.join("\n"), language: fence[1] || "text" },
      });
      index += 1;
      continue;
    }

    if (/^\s*\$\$\s*$/.test(line)) {
      flushParagraph();
      const equation: string[] = [];
      index += 1;
      while (index < lines.length && !/^\s*\$\$\s*$/.test(lines[index])) {
        equation.push(lines[index]);
        index += 1;
      }
      result.push({ kind: "equation", data: { text: equation.join("\n").trim() } });
      index += 1;
      continue;
    }

    if (
      line.includes("|") &&
      index + 1 < lines.length &&
      /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[index + 1]) &&
      lines[index + 1].includes("-")
    ) {
      flushParagraph();
      const tableRows = [splitTableRow(line)];
      index += 2;
      while (index < lines.length && lines[index].includes("|") && lines[index].trim()) {
        tableRows.push(splitTableRow(lines[index]));
        index += 1;
      }
      const columns = Math.min(6, Math.max(...tableRows.map((row) => row.length)));
      const rows = Math.min(12, tableRows.length);
      const cells = Array.from({ length: rows * columns }, (_, cellIndex) =>
        tableRows[Math.floor(cellIndex / columns)]?.[cellIndex % columns] ?? "",
      );
      result.push({ kind: "table", data: { cells, rows, columns } });
      continue;
    }

    if (/^\s*(?:[-*+]|\d+[.)])\s+/.test(line)) {
      flushParagraph();
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items: string[] = [];
      while (index < lines.length && /^\s*(?:[-*+]|\d+[.)])\s+/.test(lines[index])) {
        items.push(plainText(lines[index].replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")));
        index += 1;
      }
      result.push({
        kind: ordered ? "ordered-list" : "list",
        data: { text: items.join("\n") },
      });
      continue;
    }

    if (!line.trim()) {
      flushParagraph();
      index += 1;
      continue;
    }

    paragraph.push(line);
    index += 1;
  }

  flushParagraph();
  return result;
}
