/* Sudoku logic: solver, generator, difficulty levels. Cells are flat indices 0-80. */
(function (root) {
  "use strict";

  const BOX = [];
  for (let i = 0; i < 81; i++) BOX.push(Math.floor(i / 27) * 3 + Math.floor((i % 9) / 3));

  // PEERS[i] -> the 20 cells sharing a row, column or box with cell i.
  const PEERS = [];
  for (let i = 0; i < 81; i++) {
    const r = Math.floor(i / 9), c = i % 9, s = new Set();
    for (let k = 0; k < 9; k++) { s.add(r * 9 + k); s.add(k * 9 + c); }
    const br = Math.floor(r / 3) * 3, bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) s.add((br + dr) * 9 + bc + dc);
    s.delete(i);
    PEERS.push(Array.from(s));
  }

  // Number of given clues [min, max] per level.
  const LEVELS = { Easy: [40, 45], Medium: [32, 36], Hard: [26, 30] };

  const POP = new Uint8Array(1024);
  for (let m = 1; m < 1024; m++) POP[m] = POP[m >> 1] + (m & 1);

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Backtracking solver (bitmasks, fewest-candidates-first). Stops at `limit` solutions.
  function solve(flat, limit, randomize) {
    const g = flat.slice();
    const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
    for (let i = 0; i < 81; i++) {
      const v = g[i];
      if (v) {
        const bit = 1 << v, r = (i / 9) | 0, c = i % 9, b = BOX[i];
        if ((rows[r] & bit) || (cols[c] & bit) || (boxes[b] & bit)) return { count: 0, first: null };
        rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
      }
    }
    let found = 0, first = null;

    function search() {
      let best = -1, bestAvail = 0, bestN = 10;
      for (let i = 0; i < 81; i++) {
        if (g[i] === 0) {
          const avail = ~(rows[(i / 9) | 0] | cols[i % 9] | boxes[BOX[i]]) & 0x3FE;
          if (avail === 0) return;
          const n = POP[avail];
          if (n < bestN) { best = i; bestAvail = avail; bestN = n; if (n === 1) break; }
        }
      }
      if (best < 0) { found++; if (!first) first = g.slice(); return; }
      const r = (best / 9) | 0, c = best % 9, b = BOX[best];
      const digits = [];
      for (let d = 1; d <= 9; d++) if ((bestAvail >> d) & 1) digits.push(d);
      if (randomize) shuffle(digits);
      for (const d of digits) {
        const bit = 1 << d;
        g[best] = d; rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
        search();
        g[best] = 0; rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
        if (found >= limit) return;
      }
    }
    search();
    return { count: found, first };
  }

  function countSolutions(flat, limit) {
    return solve(flat, limit || 2, false).count;
  }

  function generateSolution() {
    return solve(new Array(81).fill(0), 1, true).first;
  }

  // Returns { puzzle, solution } (flat arrays). Every puzzle has exactly one solution.
  function generatePuzzle(level) {
    const range = LEVELS[level];
    if (!range) throw new Error("Unknown level: " + level);
    const lo = range[0], hi = range[1];
    let best = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const solution = generateSolution();
      const target = lo + Math.floor(Math.random() * (hi - lo + 1));
      const puzzle = solution.slice();
      const order = shuffle(Array.from({ length: 81 }, (_, i) => i));
      let clues = 81;
      for (const i of order) {
        if (clues <= target) break;
        const saved = puzzle[i];
        puzzle[i] = 0;
        if (solve(puzzle, 2, false).count === 1) clues--;
        else puzzle[i] = saved;
      }
      if (!best || clues < best.clues) best = { clues, puzzle, solution };
      if (clues <= hi) break;
    }
    return { puzzle: best.puzzle, solution: best.solution };
  }

  const api = { BOX, PEERS, LEVELS, countSolutions, generateSolution, generatePuzzle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SudokuLogic = api;
})(typeof self !== "undefined" ? self : this);
