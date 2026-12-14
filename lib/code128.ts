/**
 * Code 128 (code set B) barcodes for printed orders of payment, read by the Treasurer's handheld
 * 1D scanners. Code set B carries every printable ASCII character, which covers ETRACS payment-order
 * codes (`prefix:objid`). Pure: the SVG is built on the server and prints crisply at any DPI.
 */

/** Bar/space widths of symbols 0–106 (bar first); 106 is the stop symbol (7 elements). */
const WIDTHS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];
const START_B = 104;
const STOP = 106;

const modules = (value: number) =>
  [...WIDTHS[value]].map((w, i) => (i % 2 === 0 ? "1" : "0").repeat(Number(w))).join("");

/** The bar pattern ("1" = bar module, "0" = space module) with start, checksum and stop; no quiet zone. */
export function code128Modules(text: string): string {
  if (text.length === 0) throw new Error("Code 128: unsupported character (empty text)");
  const values = [...text].map((ch) => {
    const code = ch.codePointAt(0)!;
    if (code < 32 || code > 126) throw new Error(`Code 128: unsupported character ${JSON.stringify(ch)}`);
    return code - 32;
  });
  const checksum = values.reduce((sum, v, i) => sum + v * (i + 1), START_B) % 103;
  return [START_B, ...values, checksum, STOP].map(modules).join("");
}

/** Narrowest bar module, in mm: 10 mil, read by ordinary handheld 1D scanners. */
export const MIN_MODULE_MM = 0.25;

/**
 * An SVG of the barcode. `module` is the preferred bar module in mm, narrowed so the whole barcode
 * (quiet zones included) fits `maxWidth` mm, but never below MIN_MODULE_MM. `height` is the bar
 * height in mm, `quiet` the blank margin each side in modules.
 */
export function code128Svg(text: string, opts: { module?: number; maxWidth?: number; height?: number; quiet?: number } = {}): string {
  const { height = 15, quiet = 10, maxWidth = 118 } = opts;
  const bars = code128Modules(text);
  const total = bars.length + 2 * quiet;
  const moduleMm = Math.max(MIN_MODULE_MM, Math.min(opts.module ?? 0.38, maxWidth / total));
  const rects: string[] = [];
  for (let i = 0; i < bars.length; ) {
    if (bars[i] === "0") { i++; continue; }
    let j = i;
    while (bars[j] === "1") j++;
    rects.push(`<rect x="${quiet + i}" y="0" width="${j - i}" height="1"/>`);
    i = j;
  }
  const mm = (n: number) => Number(n.toFixed(2));
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} 1" width="${mm(total * moduleMm)}mm" height="${mm(height)}mm" ` +
    `preserveAspectRatio="none" shape-rendering="crispEdges" role="img" aria-label="Barcode ${text.replace(/[<>&"]/g, "")}">` +
    `<rect width="${total}" height="1" fill="#fff"/><g fill="#000">${rects.join("")}</g></svg>`
  );
}

/** The bars as [start, width] runs in modules (no quiet zone), for drawing with rectangles (e.g. jsPDF). */
export function code128Bars(text: string): [number, number][] {
  const bars = code128Modules(text);
  const runs: [number, number][] = [];
  for (let i = 0; i < bars.length; ) {
    if (bars[i] === "0") { i++; continue; }
    let j = i;
    while (bars[j] === "1") j++;
    runs.push([i, j - i]);
    i = j;
  }
  return runs;
}
