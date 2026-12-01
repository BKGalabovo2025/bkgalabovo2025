/**
 * Exports a rendered printable HTML element as an EDITABLE Microsoft Word (.doc) file
 * that visually matches the PDF export.
 *
 * Word cannot render flex/grid/Tailwind, so the live DOM is laid out in the browser and
 * then converted to Word-friendly HTML:
 *  - every computed style (font, colour, border, padding, background …) is inlined,
 *  - flex/grid rows are rebuilt as tables whose column widths follow the real layout,
 *  - boxed blocks become single-cell tables (reliable borders/backgrounds in Word),
 *  - images are embedded as base64 so logos/signatures work offline.
 */

const PX_TO_PT = 0.75;
const SAFE_FONTS = [
  "Segoe UI",
  "Arial",
  "Helvetica",
  "Times New Roman",
  "Calibri",
  "Verdana",
  "Tahoma",
  "Georgia",
  "Courier New",
];

interface Ctx {
  colorCtx: CanvasRenderingContext2D | null;
  /** First-seen column widths per column count + header signature, so multi-page split tables line up without distorting unrelated tables. */
  grids: Map<string, number[]>;
}

function gridEdges(table: HTMLTableElement): number[] {
  const left = table.getBoundingClientRect().left;
  const raw: number[] = [0];
  Array.from(table.rows).forEach((row) =>
    Array.from(row.cells).forEach((cell) => {
      const r = cell.getBoundingClientRect();
      raw.push(r.left - left, r.right - left);
    })
  );
  raw.sort((a, b) => a - b);
  const edges: number[] = [];
  raw.forEach((v) => {
    const last = edges[edges.length - 1];
    if (last === undefined || v - last > 1.5) edges.push(v);
  });
  return edges;
}

function nearestEdge(edges: number[], value: number): number {
  let best = 0;
  edges.forEach((e, i) => {
    if (Math.abs(e - value) < Math.abs(edges[best] - value)) best = i;
  });
  return best;
}

function pt(px: number): string {
  return `${Math.round(px * PX_TO_PT * 100) / 100}pt`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function toRgb(ctx: Ctx, color: string): string {
  if (!color || color === "transparent") return "transparent";
  if (/^#[0-9a-f]{3,8}$/i.test(color)) return color;
  const c = ctx.colorCtx;
  if (!c) return "#000000";
  c.clearRect(0, 0, 1, 1);
  c.fillStyle = "#000000";
  c.fillStyle = color;
  c.fillRect(0, 0, 1, 1);
  const d = c.getImageData(0, 0, 1, 1).data;
  if (d[3] === 0) return "transparent";
  if (d[3] < 255) {
    const a = d[3] / 255;
    const r = Math.round(d[0] * a + 255 * (1 - a));
    const g = Math.round(d[1] * a + 255 * (1 - a));
    const b = Math.round(d[2] * a + 255 * (1 - a));
    return `rgb(${r},${g},${b})`;
  }
  return `rgb(${d[0]},${d[1]},${d[2]})`;
}

function fontFamily(cs: CSSStyleDeclaration): string {
  const names = cs.fontFamily
    .split(",")
    .map((n) => n.trim().replace(/^["']|["']$/g, ""));
  const found = names.find((n) =>
    SAFE_FONTS.some((f) => f.toLowerCase() === n.toLowerCase())
  );
  return `'${found ?? "Arial"}'`;
}

function textStyle(cs: CSSStyleDeclaration, ctx: Ctx): string {
  const parts = [
    `font-family:${fontFamily(cs)}`,
    `font-size:${pt(parseFloat(cs.fontSize))}`,
    `font-weight:${cs.fontWeight}`,
    `color:${toRgb(ctx, cs.color)}`,
  ];
  if (cs.fontStyle !== "normal") parts.push(`font-style:${cs.fontStyle}`);
  if (cs.textDecorationLine && cs.textDecorationLine !== "none") {
    parts.push(`text-decoration:${cs.textDecorationLine}`);
  }
  if (cs.textTransform !== "none") {
    parts.push(`text-transform:${cs.textTransform}`);
  }
  if (cs.letterSpacing !== "normal" && parseFloat(cs.letterSpacing) !== 0) {
    parts.push(`letter-spacing:${pt(parseFloat(cs.letterSpacing))}`);
  }
  return parts.join(";");
}

function blockTextStyle(cs: CSSStyleDeclaration): string {
  const parts: string[] = [];
  const align = cs.textAlign;
  if (["center", "right", "justify"].includes(align)) {
    parts.push(`text-align:${align}`);
  }
  const lh = parseFloat(cs.lineHeight);
  if (!Number.isNaN(lh)) {
    parts.push(`line-height:${pt(lh)}`, "mso-line-height-rule:exactly");
  }
  return parts.join(";");
}

function sideBorder(
  cs: CSSStyleDeclaration,
  side: "Top" | "Right" | "Bottom" | "Left",
  ctx: Ctx
): string | null {
  const width = parseFloat(
    cs.getPropertyValue(`border-${side.toLowerCase()}-width`)
  );
  const style = cs.getPropertyValue(`border-${side.toLowerCase()}-style`);
  if (!width || style === "none" || style === "hidden") return null;
  const color = toRgb(
    ctx,
    cs.getPropertyValue(`border-${side.toLowerCase()}-color`)
  );
  const w = Math.max(0.5, Math.round(width * PX_TO_PT * 100) / 100);
  return `border-${side.toLowerCase()}:${w}pt ${style} ${color}`;
}

function bordersCss(cs: CSSStyleDeclaration, ctx: Ctx): string[] {
  return (["Top", "Right", "Bottom", "Left"] as const)
    .map((s) => sideBorder(cs, s, ctx))
    .filter((v): v is string => v !== null);
}

function paddingCss(cs: CSSStyleDeclaration): string {
  const v = [
    cs.paddingTop,
    cs.paddingRight,
    cs.paddingBottom,
    cs.paddingLeft,
  ].map((p) => pt(parseFloat(p) || 0));
  return `padding:${v.join(" ")}`;
}

function hasBox(cs: CSSStyleDeclaration, ctx: Ctx): boolean {
  if (bordersCss(cs, ctx).length > 0) return true;
  return toRgb(ctx, cs.backgroundColor) !== "transparent";
}

function spacer(px: number): string {
  if (px < 1) return "";
  const h = pt(px);
  return `<div style="height:${h};line-height:${h};font-size:1pt;mso-line-height-rule:exactly">&nbsp;</div>`;
}

function isHidden(el: Element, cs: CSSStyleDeclaration): boolean {
  if (cs.display === "none" || cs.visibility === "hidden") return true;
  if (cs.position === "absolute" || cs.position === "fixed") return true;
  return ["SCRIPT", "STYLE", "NOSCRIPT", "BUTTON"].includes(el.tagName);
}

function isRowContainer(cs: CSSStyleDeclaration): boolean {
  if (cs.display === "grid" || cs.display === "inline-grid") return true;
  const flex = cs.display === "flex" || cs.display === "inline-flex";
  return flex && cs.flexDirection.startsWith("row");
}

function visibleChildren(el: Element): HTMLElement[] {
  return Array.from(el.children).filter((c): c is HTMLElement => {
    if (!(c instanceof HTMLElement)) return false;
    return !isHidden(c, getComputedStyle(c));
  });
}

function textNodeHtml(node: Text, parentCs: CSSStyleDeclaration): string {
  const raw = node.textContent ?? "";
  const ws = parentCs.whiteSpace;
  if (ws.startsWith("pre")) {
    return escapeHtml(raw)
      .replace(/\r/g, "")
      .replace(/ {2,}/g, (m) => "&nbsp;".repeat(m.length))
      .replace(/\n/g, "<br />");
  }
  return escapeHtml(raw.replace(/\s+/g, " "));
}

function imgHtml(img: HTMLImageElement): string {
  const rect = img.getBoundingClientRect();
  let wPx = rect.width;
  let hPx = rect.height;
  if ((!wPx || !hPx) && img.naturalWidth && img.naturalHeight) {
    const cs = getComputedStyle(img);
    const cssH = parseFloat(cs.height);
    const cssW = parseFloat(cs.width);
    if (cssH) {
      hPx = cssH;
      wPx = (img.naturalWidth / img.naturalHeight) * cssH;
    } else if (cssW) {
      wPx = cssW;
      hPx = (img.naturalHeight / img.naturalWidth) * cssW;
    } else {
      wPx = img.naturalWidth;
      hPx = img.naturalHeight;
    }
  }
  const w = Math.round(wPx * PX_TO_PT);
  const h = Math.round(hPx * PX_TO_PT);
  if (!w || !h) return "";
  return `<img src="${img.src}" width="${w}" height="${h}" style="width:${w}pt;height:${h}pt" />`;
}

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some((c) => {
    const d = getComputedStyle(c).display;
    return !d.startsWith("inline") && d !== "none" && c.tagName !== "BR";
  });
}

function isFlexColumn(cs: CSSStyleDeclaration): boolean {
  return (
    (cs.display === "flex" || cs.display === "inline-flex") &&
    cs.flexDirection.startsWith("column")
  );
}

/**
 * In a flex column (e.g. a page with justify-content:space-between) the browser
 * distributes leftover space between children. Word cannot, so that space is
 * reproduced explicitly with spacer blocks (keeps footers at the page bottom).
 */
function convertFlexColumnChildren(el: Element, ctx: Ctx): string {
  let out = "";
  let prevBottom: number | null = null;
  let prevMarginBottom = 0;
  visibleChildren(el).forEach((child) => {
    const rect = child.getBoundingClientRect();
    const ccs = getComputedStyle(child);
    if (prevBottom !== null) {
      const extra =
        rect.top -
        prevBottom -
        prevMarginBottom -
        (parseFloat(ccs.marginTop) || 0);
      if (extra > 8) out += spacer(extra > 40 ? extra - 24 : extra);
    }
    out += convertElement(child, ctx);
    prevBottom = rect.bottom;
    prevMarginBottom = parseFloat(ccs.marginBottom) || 0;
  });
  return out;
}

function convertChildNodes(el: Element, ctx: Ctx): string {
  const cs = getComputedStyle(el);
  if (isFlexColumn(cs)) return convertFlexColumnChildren(el, ctx);
  const mixedBlocks = hasBlockChild(el);
  let out = "";
  el.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node as Text;
      if (mixedBlocks && !(t.textContent ?? "").trim()) return;
      out += textNodeHtml(t, cs);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      out += convertElement(node as HTMLElement, ctx);
    }
  });
  return out;
}

function convertCellChild(child: HTMLElement, ctx: Ctx): string {
  if (child.tagName === "IMG") return imgHtml(child as HTMLImageElement);
  if (child.tagName === "TABLE")
    return convertTable(child as HTMLTableElement, ctx);
  return convertBlock(child, ctx);
}

function convertRowContainer(el: HTMLElement, ctx: Ctx): string {
  const cs = getComputedStyle(el);
  const kids = visibleChildren(el);
  if (kids.length === 0) return convertBlock(el, ctx, false);

  const box = el.getBoundingClientRect();
  const contentLeft = box.left + (parseFloat(cs.paddingLeft) || 0);
  const contentWidth =
    box.width -
    (parseFloat(cs.paddingLeft) || 0) -
    (parseFloat(cs.paddingRight) || 0);
  if (contentWidth <= 0) return "";

  // group children into visual rows (children that overlap vertically share a row)
  const rows: HTMLElement[][] = [];
  let rowBottom = -Infinity;
  kids.forEach((k) => {
    const r = k.getBoundingClientRect();
    const last = rows[rows.length - 1];
    if (last && r.top < rowBottom - 1) {
      last.push(k);
      rowBottom = Math.max(rowBottom, r.bottom);
    } else {
      rows.push([k]);
      rowBottom = r.bottom;
    }
  });

  const valign =
    cs.alignItems === "center"
      ? "middle"
      : cs.alignItems === "flex-end"
        ? "bottom"
        : "top";

  const rowGap = parseFloat(cs.rowGap) || 0;
  const html = rows
    .map((row, ri) => {
      const cells: string[] = [];
      let cursor = contentLeft;
      row.forEach((child) => {
        const r = child.getBoundingClientRect();
        const lead = r.left - cursor;
        if (lead > 1.5) {
          cells.push(
            `<td width="${((lead / contentWidth) * 100).toFixed(2)}%" style="width:${((lead / contentWidth) * 100).toFixed(2)}%"></td>`
          );
        }
        const pct = ((r.width / contentWidth) * 100).toFixed(2);
        cells.push(
          `<td width="${pct}%" valign="${valign}" style="width:${pct}%;vertical-align:${valign};padding:0">${convertCellChild(child, ctx)}</td>`
        );
        cursor = r.right;
      });
      const tail = contentLeft + contentWidth - cursor;
      if (tail > 1.5) {
        cells.push(
          `<td width="${((tail / contentWidth) * 100).toFixed(2)}%" style="width:${((tail / contentWidth) * 100).toFixed(2)}%"></td>`
        );
      }
      const table = `<table width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;table-layout:fixed"><tr>${cells.join("")}</tr></table>`;
      return (ri > 0 ? spacer(rowGap) : "") + table;
    })
    .join("");

  return wrapBox(el, cs, html, ctx);
}

function wrapBox(
  el: HTMLElement,
  cs: CSSStyleDeclaration,
  inner: string,
  ctx: Ctx
): string {
  const rawMarginTop = parseFloat(cs.marginTop) || 0;
  // Large gaps come from "margin-top:auto" (bottom-pinned footers); trim a little
  // so Word's slightly different text metrics never push the page onto a new sheet.
  const marginTop = rawMarginTop > 40 ? rawMarginTop - 14 : rawMarginTop;
  const marginBottom = parseFloat(cs.marginBottom) || 0;
  const padded =
    ["Top", "Right", "Bottom", "Left"].some(
      (s) => parseFloat(cs.getPropertyValue(`padding-${s.toLowerCase()}`)) > 0
    ) || hasBox(cs, ctx);
  if (!padded) {
    return spacer(marginTop) + inner + spacer(marginBottom);
  }
  const bg = toRgb(ctx, cs.backgroundColor);
  const style = [
    ...bordersCss(cs, ctx),
    paddingCss(cs),
    bg !== "transparent" ? `background:${bg}` : "",
    "vertical-align:top",
  ]
    .filter(Boolean)
    .join(";");
  void el;
  return `${spacer(marginTop)}<table width="100%" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse"><tr><td style="${style}">${inner}</td></tr></table>${spacer(marginBottom)}`;
}

/** Converts an element that acts as a block (div, p, section …). */
function convertBlock(el: HTMLElement, ctx: Ctx, allowBox = true): string {
  const cs = getComputedStyle(el);
  if (isRowContainer(cs) && visibleChildren(el).length > 0) {
    return convertRowContainer(el, ctx);
  }
  const inner = convertChildNodes(el, ctx);
  const style = `margin:0;${textStyle(cs, ctx)};${blockTextStyle(cs)}`;
  const tag = hasBlockChild(el) ? "div" : "p";
  const content = `<${tag} style="${style}">${inner || "&nbsp;"}</${tag}>`;
  if (!allowBox) return content;
  return wrapBox(el, cs, content, ctx);
}

function convertTable(el: HTMLTableElement, ctx: Ctx): string {
  const cs = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const collapsed = cs.borderCollapse === "collapse";

  // Shared column grid: first table with this column count + header signature
  // defines the widths so multi-page split tables line up without affecting unrelated tables.
  const edges = gridEdges(el);
  const ownWidths = edges.slice(1).map((e, i) => e - edges[i]);
  const headerSig = el.rows[0]
    ? Array.from(el.rows[0].cells)
        .map((c) => (c.textContent ?? "").trim().replace(/\s+/g, " "))
        .join("|")
    : "";
  const gridKey = `${ownWidths.length}:${headerSig}`;
  let sharedWidths = ctx.grids.get(gridKey);
  if (!sharedWidths) {
    sharedWidths = ownWidths;
    ctx.grids.set(gridKey, ownWidths);
  }
  const sharedTotal = sharedWidths.reduce((a, b) => a + b, 0) || 1;
  const scale = rect.width / sharedTotal;
  const colWidths = sharedWidths.map((w) => w * scale);
  const colgroup = `<colgroup>${colWidths
    .map(
      (w) =>
        `<col width="${Math.round(w * PX_TO_PT)}" style="width:${pt(w)}" />`
    )
    .join("")}</colgroup>`;
  const cellWidthPt = (cell: HTMLTableCellElement): string => {
    const r = cell.getBoundingClientRect();
    const i0 = nearestEdge(edges, r.left - rect.left);
    const i1 = nearestEdge(edges, r.right - rect.left);
    let w = 0;
    for (let i = i0; i < i1 && i < colWidths.length; i++) w += colWidths[i];
    return pt(w || r.width);
  };
  const rowsHtml = Array.from(el.rows)
    .map((row) => {
      const rcs = getComputedStyle(row);
      const cells = Array.from(row.cells)
        .map((cell) => {
          const ccs = getComputedStyle(cell);
          const tag = cell.tagName.toLowerCase();
          const bg = toRgb(ctx, ccs.backgroundColor);
          const style = [
            ...bordersCss(ccs, ctx),
            paddingCss(ccs),
            bg !== "transparent" ? `background:${bg}` : "",
            `vertical-align:${ccs.verticalAlign === "middle" ? "middle" : ccs.verticalAlign === "bottom" ? "bottom" : "top"}`,
            `width:${cellWidthPt(cell)}`,
          ]
            .filter(Boolean)
            .join(";");
          const attrs = [
            cell.colSpan > 1 ? `colspan="${cell.colSpan}"` : "",
            cell.rowSpan > 1 ? `rowspan="${cell.rowSpan}"` : "",
          ]
            .filter(Boolean)
            .join(" ");
          const inner = convertChildNodes(cell, ctx);
          const pStyle = `margin:0;${textStyle(ccs, ctx)};${blockTextStyle(ccs)}`;
          return `<${tag} ${attrs} style="${style}"><${hasBlockChild(cell) ? "div" : "p"} style="${pStyle}">${inner || "&nbsp;"}</${hasBlockChild(cell) ? "div" : "p"}></${tag}>`;
        })
        .join("");
      const h = row.getBoundingClientRect().height;
      return `<tr style="height:${pt(h)}${rcs.display === "none" ? ";display:none" : ""}">${cells}</tr>`;
    })
    .join("");
  const parentWidth = el.parentElement?.getBoundingClientRect().width ?? 0;
  const tableWidth =
    parentWidth > 0 && rect.width >= parentWidth - 2 ? "100%" : pt(rect.width);
  const table = `<table cellpadding="0" cellspacing="0" style="width:${tableWidth};border-collapse:${collapsed ? "collapse" : "separate"};table-layout:fixed">${colgroup}${rowsHtml}</table>`;
  return wrapBox(el, cs, table, ctx);
}

function convertElement(el: HTMLElement, ctx: Ctx): string {
  const cs = getComputedStyle(el);
  if (isHidden(el, cs)) return "";
  const tag = el.tagName;
  if (tag === "BR") return "<br />";
  if (tag === "IMG") return imgHtml(el as HTMLImageElement);
  if (tag === "HR") {
    return `<div style="border-top:0.75pt solid #000;font-size:1pt;line-height:1pt">&nbsp;</div>`;
  }
  if (tag === "TABLE") return convertTable(el as HTMLTableElement, ctx);
  if (tag === "SVG" || tag === "svg" || el instanceof SVGElement) return "";
  if (cs.display.startsWith("inline")) {
    const style = [textStyle(cs, ctx)];
    const bg = toRgb(ctx, cs.backgroundColor);
    if (bg !== "transparent") style.push(`background:${bg}`);
    return `<span style="${style.join(";")}">${convertChildNodes(el, ctx)}</span>`;
  }
  return convertBlock(el, ctx);
}

async function toDataUri(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) return "";
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () =>
      resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error("FileReader failed"));
    reader.readAsDataURL(blob);
  });
}

async function inlineImages(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll("img"));
  await Promise.all(
    images.map(async (img) => {
      img.loading = "eager";
      img.removeAttribute("srcset");
      const rawSrc = img.getAttribute("src") || "";
      if (!rawSrc) return;
      if (!rawSrc.startsWith("data:")) {
        try {
          const url = new URL(rawSrc, window.location.origin).toString();
          const dataUri = await toDataUri(url);
          if (dataUri) img.src = dataUri;
        } catch {
          // keep original src
        }
      }
      try {
        await img.decode();
      } catch {
        // image failed to decode - size falls back below
      }
    })
  );
}

function pxToMm(px: number): number {
  return Math.round(((px * 25.4) / 96) * 10) / 10;
}

interface MhtImage {
  name: string;
  mime: string;
  base64: string;
}

/** Word ignores data: URIs in HTML, so images are moved to MHTML parts. */
function extractImages(html: string): { html: string; images: MhtImage[] } {
  const images: MhtImage[] = [];
  const seen = new Map<string, string>();
  const out = html.replace(
    /src="data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)"/gi,
    (_m, mime: string, b64: string) => {
      let name = seen.get(b64);
      if (!name) {
        const ext = mime
          .split("/")[1]
          .replace("jpeg", "jpg")
          .replace("+xml", "");
        name = `image${String(images.length + 1).padStart(3, "0")}.${ext}`;
        seen.set(b64, name);
        images.push({ name, mime, base64: b64 });
      }
      return `src="file:///C:/doc/${name}"`;
    }
  );
  return { html: out, images };
}

function toBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function wrap76(b64: string): string {
  return b64.replace(/(.{76})/g, "$1\r\n");
}

function buildMhtml(html: string, images: MhtImage[]): string {
  const boundary = "----=_NextPart_01D00000.00000000";
  const base = "file:///C:/doc";
  const parts = [
    "MIME-Version: 1.0",
    `Content-Type: multipart/related; boundary="${boundary}"; type="text/html"`,
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    `Content-Location: ${base}/document.htm`,
    "",
    wrap76(toBase64Utf8(html)),
    "",
  ];
  images.forEach((img) => {
    parts.push(
      `--${boundary}`,
      `Content-Type: ${img.mime}`,
      "Content-Transfer-Encoding: base64",
      `Content-Location: ${base}/${img.name}`,
      "",
      wrap76(img.base64),
      ""
    );
  });
  parts.push(`--${boundary}--`, "");
  return parts.join("\r\n");
}

export async function generateWordFromElement(
  element: HTMLElement,
  filename: string,
  orientation: "portrait" | "landscape" = "portrait"
): Promise<void> {
  const isLandscape = orientation === "landscape";
  const pageWidthPx = isLandscape ? 1123 : 794;
  const pageHeightPx = isLandscape ? 794 : 1123;

  // Lay out a visible off-screen copy so computed styles/geometry are real.
  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${pageWidthPx}px;background:#fff;z-index:-1`;
  const cloned = element.cloneNode(true) as HTMLElement;
  cloned.removeAttribute("id");
  cloned.classList.remove("hidden");
  cloned.style.display = "block";
  host.appendChild(cloned);
  const hadDark = document.documentElement.classList.contains("dark");
  if (hadDark) document.documentElement.classList.remove("dark");
  document.body.appendChild(host);

  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx: Ctx = {
    colorCtx: canvas.getContext("2d", { willReadFrequently: true }),
    grids: new Map(),
  };

  let bodyHtml = "";
  let margins = { top: 10, right: 12, bottom: 10, left: 12 };
  try {
    await inlineImages(cloned);

    const childPages = Array.from(
      cloned.querySelectorAll<HTMLElement>(".pdf-page")
    );
    let pages: HTMLElement[] = [cloned];
    if (childPages.length > 0) pages = childPages;
    else if (cloned.classList.contains("pdf-page")) pages = [cloned];

    const pcs = getComputedStyle(pages[0]);
    const minPx = 38; // ~10mm minimum Word page margin
    const padPx = {
      top: Math.max(parseFloat(pcs.paddingTop) || 0, minPx),
      right: Math.max(parseFloat(pcs.paddingRight) || 0, minPx),
      bottom: Math.max(parseFloat(pcs.paddingBottom) || 0, minPx),
      left: Math.max(parseFloat(pcs.paddingLeft) || 0, minPx),
    };
    margins = {
      top: pxToMm(padPx.top),
      right: pxToMm(padPx.right),
      bottom: pxToMm(padPx.bottom),
      left: pxToMm(padPx.left),
    };

    // Re-flow every page into Word's real content box so wrapping/columns match,
    // and keep the exact page height so bottom-pinned footers stay at the bottom.
    const contentPx = pageWidthPx - padPx.left - padPx.right;
    const contentHeightPx = pageHeightPx - padPx.top - padPx.bottom - 16;
    pages.forEach((page) => {
      page.style.width = `${contentPx}px`;
      page.style.minWidth = "0";
      page.style.maxWidth = `${contentPx}px`;
      page.style.height = `${contentHeightPx}px`;
      page.style.minHeight = `${contentHeightPx}px`;
      page.style.maxHeight = "none";
      page.style.padding = "0";
      page.style.margin = "0";
      page.style.boxSizing = "border-box";
      page.style.overflow = "visible";
    });

    bodyHtml = pages
      .map((page, i) => {
        // Page box itself (size/padding) is represented by Word's page setup.
        const kids = convertChildNodes(page, ctx);
        const brk = i < pages.length - 1 ? "page-break-after:always;" : "";
        return `<div style="${brk}">${kids}</div>`;
      })
      .join("\n");
  } finally {
    document.body.removeChild(host);
    if (hadDark) document.documentElement.classList.add("dark");
  }

  const pageSize = isLandscape ? "297mm 210mm" : "210mm 297mm";

  const wordHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(filename)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page Section1 {
      size: ${pageSize};
      mso-page-orientation: ${isLandscape ? "landscape" : "portrait"};
      margin: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm;
    }
    div.Section1 { page: Section1; }
    body { font-family: Arial, Helvetica, sans-serif; color:#000; background:#fff; margin:0; padding:0; }
    p { margin:0; }
    table { border-collapse: collapse; }
  </style>
</head>
<body>
  <div class="Section1">
${bodyHtml}
  </div>
</body>
</html>`;

  const { html: mhtHtml, images: mhtImages } = extractImages(wordHtml);
  const mht = buildMhtml(mhtHtml, mhtImages);

  const blob = new Blob([mht], {
    type: "application/msword",
  });

  const safeName = filename.replace(/[/\\?%*:|"<>]/g, "_");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = safeName.endsWith(".doc") ? safeName : `${safeName}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
