// A 5x7 dot-matrix font for the printer's display. Glyphs are drawn as paths,
// so the SVG never depends on the fonts installed on the viewer's device.
// Each glyph is five columns; bit 0 is the top dot, bit 7 is the descender.
const GLYPHS = {
  '!': '00005F0000', '%': '2313086462', '(': '001C224100', ')': '0041221C00',
  '+': '08083E0808', ',': '0080703000', '-': '0808080808', '.': '0000606000',
  '/': '2010080402', ':': '0000140000', '@': '3E415D594E',
  0: '3E5149453E', 1: '00427F4000', 2: '7249494946', 3: '2141494D33', 4: '1814127F10',
  5: '2745454539', 6: '3C4A494931', 7: '4121110907', 8: '3649494936', 9: '464949291E',
  A: '7C1211127C', B: '7F49494936', C: '3E41414122', D: '7F4141413E', E: '7F49494941',
  F: '7F09090901', G: '3E41415173', H: '7F0808087F', I: '00417F4100', J: '2040413F01',
  K: '7F08142241', L: '7F40404040', M: '7F021C027F', N: '7F0408107F', O: '3E4141413E',
  P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '2649494932', T: '03017F0103',
  U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0304780403',
  Z: '6159494D43',
  a: '2054547840', b: '7F28444438', c: '3844444428', d: '384444287F', e: '3854545418',
  f: '00087E0902', g: '18A4A49C78', h: '7F08040478', i: '00447D4000', j: '2040403D00',
  k: '7F10284400', l: '00417F4000', m: '7C04780478', n: '7C08040478', o: '3844444438',
  p: 'FC18242418', q: '18242418FC', r: '7C08040408', s: '4854545424', t: '04043F4424',
  u: '3C4040207C', v: '1C2040201C', w: '3C4030403C', x: '4428102844', y: '4C9090907C',
  z: '4464544C44',
};
const SPACE_WIDTH = 3;

function columnsOf(char) {
  if (char === ' ') return Array(SPACE_WIDTH).fill(0);
  const hex = GLYPHS[char] ?? GLYPHS['-'];
  const columns = hex.match(/../g).map((pair) => parseInt(pair, 16));
  while (columns[0] === 0) columns.shift();
  while (columns.at(-1) === 0) columns.pop();
  return columns;
}

/** Width of a line of text, in dots. */
export function textWidth(text) {
  return [...text].reduce((sum, char) => sum + columnsOf(char).length + 1, -1);
}

/** Path data for a line of text; draw it with stroke-width 1. One unit is one dot. */
export function textPath(text, x = 0, y = 0) {
  let path = '';
  let cursor = x;
  for (const char of text) {
    for (const column of columnsOf(char)) {
      for (let row = 0; row < 8; row++) {
        if (!(column >> row & 1)) continue;
        let end = row;
        while (end < 7 && column >> (end + 1) & 1) end++;
        path += `M${round(cursor + 0.5)} ${round(y + row)}v${end - row + 1}`;
        row = end;
      }
      cursor++;
    }
    cursor++;
  }
  return path;
}

const round = (value) => +value.toFixed(2);
