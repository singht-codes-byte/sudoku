// Run with: node test.js
const assert = require("assert");
const L = require("./logic.js");
const { GameState } = require("./state.js");

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("ok   - " + name); }
  catch (e) { console.log("FAIL - " + name + "\n       " + e.message); process.exitCode = 1; }
}
const clues = (p) => p.filter((v) => v !== 0).length;
const fresh = (level = "Easy") => {
  const { puzzle, solution } = L.generatePuzzle(level);
  const st = GameState.create(puzzle, solution, level);
  const i = puzzle.findIndex((v) => v === 0);
  return { puzzle, solution, st, i };
};

test("generated solution is valid", () => {
  assert.strictEqual(L.countSolutions(L.generateSolution()), 1);
});

test("levels: unique solution and clue range", () => {
  for (const [level, [lo, hi]] of Object.entries(L.LEVELS)) {
    for (let k = 0; k < 4; k++) {
      const { puzzle, solution } = L.generatePuzzle(level);
      assert.strictEqual(L.countSolutions(puzzle), 1, level);
      const n = clues(puzzle);
      assert.ok(n >= lo && n <= hi, level + ": " + n + " clues");
      puzzle.forEach((v, i) => { if (v) assert.strictEqual(v, solution[i]); });
    }
  }
});

test("peers", () => {
  assert.strictEqual(L.PEERS[40].length, 20);
  assert.ok(!L.PEERS[40].includes(40));
});

test("valid number clears peer notes, keeps other notes", () => {
  const { puzzle, solution, st, i } = fresh();
  const d = solution[i], other = d === 9 ? 8 : 9;
  const peers = L.PEERS[i].filter((p) => !puzzle[p]);
  for (const p of peers) { st.toggleNote(p, d); st.toggleNote(p, other); }
  st.setNumber(i, d);
  for (const p of peers) {
    assert.strictEqual((st.notes[p] >> d) & 1, 0);
    assert.strictEqual((st.notes[p] >> other) & 1, 1);
  }
  assert.ok(!st.valueConflicts().has(i));
});

test("wrong number flagged and does not remove notes", () => {
  const { puzzle, st, i } = fresh();
  const given = L.PEERS[i].find((p) => puzzle[p]);
  const bad = puzzle[given];
  const other = L.PEERS[i].find((p) => !puzzle[p]);
  st.toggleNote(other, bad);
  st.setNumber(i, bad);
  assert.ok(st.valueConflicts().has(i));
  assert.strictEqual((st.notes[other] >> bad) & 1, 1);
});

test("conflicting note flagged", () => {
  const { puzzle, st, i } = fresh();
  const d = puzzle[L.PEERS[i].find((p) => puzzle[p])];
  st.toggleNote(i, d);
  assert.strictEqual(st.noteConflicts(i), 1 << d);
});

test("givens locked; notes need an empty cell", () => {
  const { puzzle, st } = fresh();
  const g = puzzle.findIndex((v) => v !== 0);
  assert.strictEqual(st.setNumber(g, puzzle[g] === 1 ? 2 : 1), false);
  assert.strictEqual(st.toggleNote(g, 1), false);
  assert.strictEqual(st.erase(g), false);
});

test("undo/redo restores numbers and notes", () => {
  const { puzzle, solution, st, i } = fresh();
  const d = solution[i];
  const p = L.PEERS[i].find((x) => !puzzle[x]);
  st.toggleNote(p, d);
  st.setNumber(i, d);
  assert.strictEqual((st.notes[p] >> d) & 1, 0);
  st.undo();
  assert.strictEqual(st.values[i], 0);
  assert.strictEqual((st.notes[p] >> d) & 1, 1);
  st.redo();
  assert.strictEqual(st.values[i], d);
});

test("win detection", () => {
  const { puzzle, solution, st } = fresh();
  puzzle.forEach((v, i) => { if (!v) st.setNumber(i, solution[i]); });
  assert.ok(st.isComplete());
});

test("save/load roundtrip through JSON", () => {
  const { solution, st, i } = fresh();
  st.setNumber(i, solution[i]);
  const j = st.values.findIndex((v, k) => v === 0 && k !== i);
  st.toggleNote(j, 3);
  st.elapsed = 123500;
  const loaded = GameState.fromJSON(JSON.parse(JSON.stringify(st.toJSON())));
  assert.deepStrictEqual(loaded.values, st.values);
  assert.deepStrictEqual(loaded.notes, st.notes);
  assert.deepStrictEqual(loaded.given, st.given);
  assert.strictEqual(loaded.elapsed, 123500);
});

test("corrupt saves rejected", () => {
  assert.throws(() => GameState.fromJSON({ version: 1, difficulty: "Easy" }));
  assert.throws(() => GameState.fromJSON(null));
  const { st } = fresh();
  const bad = JSON.parse(JSON.stringify(st.toJSON()));
  bad.solution[0] = bad.solution[1];
  assert.throws(() => GameState.fromJSON(bad));
});

console.log("\n" + passed + " passed" + (process.exitCode ? " (with failures)" : ""));
