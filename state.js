/* Game state: board, pencil notes (bitmask per cell), conflicts, undo/redo, save/load. */
(function (root) {
  "use strict";

  const L = (typeof require === "function" && typeof module !== "undefined")
    ? require("./logic.js") : root.SudokuLogic;
  const SAVE_VERSION = 1;

  function checkArray(a, name, lo, hi) {
    if (!Array.isArray(a) || a.length !== 81) throw new Error(name + " must have 81 entries");
    for (const v of a) {
      if (!Number.isInteger(v) || v < lo || v > hi) throw new Error(name + " has an invalid value");
    }
  }

  class GameState {
    constructor(o) {
      this.difficulty = o.difficulty;
      this.solution = o.solution.slice();
      this.given = o.puzzle.map((v) => v !== 0);
      this.values = (o.values || o.puzzle).slice();
      this.notes = o.notes ? o.notes.slice() : new Array(81).fill(0); // bit d set = note d
      this.elapsed = o.elapsed || 0; // milliseconds
      this._undo = [];
      this._redo = [];
    }

    static create(puzzle, solution, difficulty) {
      return new GameState({ puzzle, solution, difficulty });
    }

    // ---------- rule checking ----------
    peerHas(i, d) {
      for (const p of L.PEERS[i]) if (this.values[p] === d) return true;
      return false;
    }

    valueConflicts() {
      const bad = new Set();
      for (let i = 0; i < 81; i++) {
        const v = this.values[i];
        if (v && this.peerHas(i, v)) bad.add(i);
      }
      return bad;
    }

    // Bitmask of this cell's notes whose digit is already placed in a peer cell.
    noteConflicts(i) {
      let m = 0;
      for (let d = 1; d <= 9; d++) {
        if (((this.notes[i] >> d) & 1) && this.peerHas(i, d)) m |= 1 << d;
      }
      return m;
    }

    isComplete() {
      return this.values.every((v) => v !== 0) && this.valueConflicts().size === 0;
    }

    hasProgress() {
      if (this._undo.length) return true;
      for (let i = 0; i < 81; i++) {
        if ((this.values[i] && !this.given[i]) || this.notes[i]) return true;
      }
      return false;
    }

    // ---------- undo / redo ----------
    _snap() { return { values: this.values.slice(), notes: this.notes.slice() }; }
    _restore(s) { this.values = s.values.slice(); this.notes = s.notes.slice(); }
    _push() { this._undo.push(this._snap()); this._redo.length = 0; }
    canUndo() { return this._undo.length > 0; }
    canRedo() { return this._redo.length > 0; }
    undo() {
      if (!this._undo.length) return false;
      this._redo.push(this._snap());
      this._restore(this._undo.pop());
      return true;
    }
    redo() {
      if (!this._redo.length) return false;
      this._undo.push(this._snap());
      this._restore(this._redo.pop());
      return true;
    }

    // ---------- moves ----------
    setNumber(i, d) {
      if (this.given[i] || this.values[i] === d) return false;
      this._push();
      this.values[i] = d;
      this.notes[i] = 0;
      // Remove the digit from peers' notes only when the number obeys the rules.
      if (!this.peerHas(i, d)) {
        const mask = ~(1 << d);
        for (const p of L.PEERS[i]) this.notes[p] &= mask;
      }
      return true;
    }

    toggleNote(i, d) {
      if (this.given[i] || this.values[i]) return false;
      this._push();
      this.notes[i] ^= (1 << d);
      return true;
    }

    erase(i) {
      if (this.given[i]) return false;
      if (this.values[i]) { this._push(); this.values[i] = 0; return true; }
      if (this.notes[i]) { this._push(); this.notes[i] = 0; return true; }
      return false;
    }

    // ---------- save / load ----------
    toJSON() {
      return {
        version: SAVE_VERSION,
        difficulty: this.difficulty,
        puzzle: this.values.map((v, i) => (this.given[i] ? v : 0)),
        solution: this.solution,
        values: this.values,
        notes: this.notes,
        elapsed: this.elapsed,
      };
    }

    static fromJSON(data) {
      if (!data || data.version !== SAVE_VERSION) throw new Error("unsupported save version");
      if (!L.LEVELS[data.difficulty]) throw new Error("unknown difficulty");
      checkArray(data.puzzle, "puzzle", 0, 9);
      checkArray(data.solution, "solution", 0, 9);
      checkArray(data.values, "values", 0, 9);
      checkArray(data.notes, "notes", 0, 1022);
      if (data.notes.some((n) => n & 1)) throw new Error("invalid notes");
      if (data.solution.includes(0) || L.countSolutions(data.solution, 2) !== 1) {
        throw new Error("solution is not a valid completed grid");
      }
      for (let i = 0; i < 81; i++) {
        if (data.puzzle[i] && (data.puzzle[i] !== data.solution[i] || data.values[i] !== data.puzzle[i])) {
          throw new Error("givens do not match");
        }
      }
      const elapsed = Number(data.elapsed || 0);
      if (!Number.isFinite(elapsed) || elapsed < 0) throw new Error("invalid elapsed time");
      return new GameState({
        puzzle: data.puzzle, solution: data.solution, difficulty: data.difficulty,
        values: data.values, notes: data.notes, elapsed,
      });
    }
  }

  const api = { GameState };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SudokuState = api;
})(typeof self !== "undefined" ? self : this);
