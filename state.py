"""Game state: board, pencil notes, conflicts, undo/redo and save/load."""
import json
import os

from logic import LEVELS, PEERS, count_solutions

SAVE_VERSION = 1


def _check_grid(grid, name):
    if (not isinstance(grid, list) or len(grid) != 9
            or any(not isinstance(row, list) or len(row) != 9 for row in grid)):
        raise ValueError(f"{name} must be a 9x9 grid")
    for row in grid:
        for v in row:
            if isinstance(v, bool) or not isinstance(v, int) or not 0 <= v <= 9:
                raise ValueError(f"{name} contains an invalid value")


class GameState:
    def __init__(self, puzzle, solution, difficulty, values=None, notes=None,
                 elapsed=0.0):
        self.difficulty = difficulty
        self.solution = [row[:] for row in solution]
        self.given = [[v != 0 for v in row] for row in puzzle]
        self.values = [row[:] for row in (values if values is not None else puzzle)]
        self.notes = [[set() for _ in range(9)] for _ in range(9)]
        if notes is not None:
            for r in range(9):
                for c in range(9):
                    self.notes[r][c] = set(notes[r][c])
        self.elapsed = float(elapsed)
        self._undo = []
        self._redo = []

    @classmethod
    def new(cls, puzzle, solution, difficulty):
        return cls(puzzle, solution, difficulty)

    # ---------- rule checking ----------
    def _peer_has(self, r, c, d):
        return any(self.values[pr][pc] == d for pr, pc in PEERS[(r, c)])

    def value_conflicts(self):
        """Set of (r, c) cells whose number clashes with a peer's number."""
        bad = set()
        for r in range(9):
            for c in range(9):
                v = self.values[r][c]
                if v and self._peer_has(r, c, v):
                    bad.add((r, c))
        return bad

    def note_conflicts(self, r, c):
        """Digits in this cell's notes that are already placed in a peer cell."""
        return {d for d in self.notes[r][c] if self._peer_has(r, c, d)}

    def is_complete(self):
        if any(v == 0 for row in self.values for v in row):
            return False
        return not self.value_conflicts()

    def has_progress(self):
        return bool(self._undo) or any(
            (self.values[r][c] and not self.given[r][c]) or self.notes[r][c]
            for r in range(9) for c in range(9))

    # ---------- undo / redo (whole-board snapshots; the board is tiny) ----------
    def _snapshot(self):
        return ([row[:] for row in self.values],
                [[set(n) for n in row] for row in self.notes])

    def _restore(self, snap):
        values, notes = snap
        self.values = [row[:] for row in values]
        self.notes = [[set(n) for n in row] for row in notes]

    def _push_undo(self):
        self._undo.append(self._snapshot())
        self._redo.clear()

    def can_undo(self):
        return bool(self._undo)

    def can_redo(self):
        return bool(self._redo)

    def undo(self):
        if not self._undo:
            return False
        self._redo.append(self._snapshot())
        self._restore(self._undo.pop())
        return True

    def redo(self):
        if not self._redo:
            return False
        self._undo.append(self._snapshot())
        self._restore(self._redo.pop())
        return True

    # ---------- moves ----------
    def set_number(self, r, c, d):
        """Place a number. Returns False if nothing changed."""
        if self.given[r][c] or self.values[r][c] == d:
            return False
        self._push_undo()
        self.values[r][c] = d
        self.notes[r][c] = set()
        # Auto-remove the digit from peers' notes, but only when the number
        # itself obeys the rules (a clashing number removes nothing).
        if not self._peer_has(r, c, d):
            for pr, pc in PEERS[(r, c)]:
                self.notes[pr][pc].discard(d)
        return True

    def toggle_note(self, r, c, d):
        """Add/remove a pencil note. Notes are only allowed in empty cells."""
        if self.given[r][c] or self.values[r][c]:
            return False
        self._push_undo()
        if d in self.notes[r][c]:
            self.notes[r][c].discard(d)
        else:
            self.notes[r][c].add(d)
        return True

    def erase(self, r, c):
        if self.given[r][c]:
            return False
        if self.values[r][c]:
            self._push_undo()
            self.values[r][c] = 0
            return True
        if self.notes[r][c]:
            self._push_undo()
            self.notes[r][c] = set()
            return True
        return False

    # ---------- save / load ----------
    def to_dict(self):
        return {
            "version": SAVE_VERSION,
            "difficulty": self.difficulty,
            "puzzle": [[self.values[r][c] if self.given[r][c] else 0
                        for c in range(9)] for r in range(9)],
            "solution": self.solution,
            "values": self.values,
            "notes": [[sorted(n) for n in row] for row in self.notes],
            "elapsed": self.elapsed,
        }

    @classmethod
    def from_dict(cls, data):
        try:
            if data.get("version") != SAVE_VERSION:
                raise ValueError("unsupported save version")
            difficulty = data["difficulty"]
            if difficulty not in LEVELS:
                raise ValueError("unknown difficulty")
            puzzle, solution, values = data["puzzle"], data["solution"], data["values"]
            for name, grid in (("puzzle", puzzle), ("solution", solution),
                               ("values", values)):
                _check_grid(grid, name)
            if count_solutions(solution) != 1 or any(0 in row for row in solution):
                raise ValueError("solution is not a valid completed grid")
            for r in range(9):
                for c in range(9):
                    if puzzle[r][c] and (puzzle[r][c] != solution[r][c]
                                         or values[r][c] != puzzle[r][c]):
                        raise ValueError("givens do not match")
            notes = data["notes"]
            if (not isinstance(notes, list) or len(notes) != 9
                    or any(not isinstance(row, list) or len(row) != 9 for row in notes)):
                raise ValueError("notes must be a 9x9 grid")
            for row in notes:
                for cell in row:
                    if (not isinstance(cell, list) or any(
                            isinstance(d, bool) or not isinstance(d, int)
                            or not 1 <= d <= 9 for d in cell)):
                        raise ValueError("invalid notes")
            elapsed = float(data.get("elapsed", 0))
            if elapsed < 0:
                raise ValueError("invalid elapsed time")
            return cls(puzzle, solution, difficulty, values, notes, elapsed)
        except (KeyError, TypeError, AttributeError) as exc:
            raise ValueError(f"corrupt save file: {exc}") from exc

    def save(self, path):
        """Write the game to `path` atomically (no half-written save files)."""
        path = os.fspath(path)  # accept str or pathlib.Path
        folder = os.path.dirname(os.path.abspath(path))
        os.makedirs(folder, exist_ok=True)
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.to_dict(), f)
        os.replace(tmp, path)

    @classmethod
    def load(cls, path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                data = json.load(f)
        except json.JSONDecodeError as exc:
            raise ValueError(f"not a valid save file: {exc}") from exc
        return cls.from_dict(data)
