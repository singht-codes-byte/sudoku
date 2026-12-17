/* Touch UI, autosave and PWA wiring for the Sudoku game. */
(function () {
  "use strict";

  const L = window.SudokuLogic;
  const GameState = window.SudokuState.GameState;
  const SAVE_KEY = "sudoku_save_v1";
  const $ = (id) => document.getElementById(id);

  let game = null;
  let sel = 40;
  let notesMode = false;
  let finished = false;
  let running = false;
  let lastTick = Date.now();

  const boardEl = $("board");
  const padEl = $("pad");
  const statusEl = $("status");

  // ---------- build board and number pad once ----------
  const cells = [];
  for (let i = 0; i < 81; i++) {
    const el = document.createElement("div");
    el.dataset.i = i;
    el.setAttribute("role", "gridcell");
    const val = document.createElement("span");
    const notes = document.createElement("div");
    notes.className = "notes";
    const marks = [];
    for (let d = 1; d <= 9; d++) {
      const m = document.createElement("i");
      notes.appendChild(m);
      marks.push(m);
    }
    el.append(val, notes);
    boardEl.appendChild(el);
    cells.push({ el, val, notes, marks });
  }

  const padBtns = [];
  for (let d = 1; d <= 9; d++) {
    const b = document.createElement("button");
    b.className = "pad-btn";
    b.innerHTML = '<span class="d">' + d + '</span><span class="n"></span>';
    b.addEventListener("click", () => enter(d));
    padEl.appendChild(b);
    padBtns.push({ btn: b, count: b.querySelector(".n") });
  }

  // ---------- helpers ----------
  function setStatus(msg) { statusEl.textContent = msg || ""; }

  function fmtTime(ms) {
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const mm = String(m).padStart(2, "0"), ss = String(sec).padStart(2, "0");
    return h ? h + ":" + mm + ":" + ss : mm + ":" + ss;
  }

  function tickElapsed() {
    const now = Date.now();
    if (running && game) game.elapsed += now - lastTick;
    lastTick = now;
  }

  // ---------- rendering ----------
  function render() {
    const bad = game.valueConflicts();
    const selVal = game.values[sel];
    const peers = new Set(L.PEERS[sel]);

    for (let i = 0; i < 81; i++) {
      const c = cells[i];
      const row = (i / 9) | 0, col = i % 9;
      let cls = "cell";
      if (col % 3 === 2 && col < 8) cls += " rb";
      if (row % 3 === 2 && row < 8) cls += " bb";
      if (peers.has(i)) cls += " peer";
      if (selVal && game.values[i] === selVal) cls += " same";
      if (bad.has(i)) cls += " err";
      if (i === sel) cls += " sel";

      const v = game.values[i];
      if (v) {
        cls += game.given[i] ? " given" : (bad.has(i) ? " user bad" : " user");
        c.val.textContent = v;
        c.notes.style.display = "none";
      } else {
        c.val.textContent = "";
        const nm = game.notes[i];
        if (nm) {
          const wrong = game.noteConflicts(i);
          c.notes.style.display = "grid";
          for (let d = 1; d <= 9; d++) {
            const mark = c.marks[d - 1];
            mark.textContent = (nm >> d) & 1 ? d : "";
            mark.className = (wrong >> d) & 1 ? "bad" : "";
          }
        } else {
          c.notes.style.display = "none";
        }
      }
      c.el.className = cls;
    }

    const counts = new Array(10).fill(0);
    for (const v of game.values) if (v) counts[v]++;
    for (let d = 1; d <= 9; d++) {
      const rem = Math.max(0, 9 - counts[d]);
      padBtns[d - 1].count.textContent = rem;
      padBtns[d - 1].btn.classList.toggle("done", rem === 0);
    }

    $("undoBtn").disabled = !game.canUndo() || finished;
    $("redoBtn").disabled = !game.canRedo() || finished;
    $("timer").textContent = fmtTime(game.elapsed);
  }

  // ---------- saving ----------
  function save() {
    tickElapsed();
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(game.toJSON()));
      return true;
    } catch (e) {
      setStatus("Warning: could not save (storage blocked or full).");
      return false;
    }
  }
  function clearSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
  }

  // ---------- game flow ----------
  function loadGame(g) {
    game = g;
    sel = 40;
    finished = g.isComplete();
    running = !finished;
    lastTick = Date.now();
    $("level").value = g.difficulty;
    $("overlay").hidden = true;
    render();
  }

  function confirmDiscard() {
    if (game && !finished && game.hasProgress()) {
      return window.confirm("Replace your current game with a new one?");
    }
    return true;
  }

  function newGame() {
    if (!confirmDiscard()) return;
    const level = $("level").value;
    setStatus("Generating a " + level + " puzzle...");
    setTimeout(function () {
      const r = L.generatePuzzle(level);
      loadGame(GameState.create(r.puzzle, r.solution, level));
      setStatus("");
      save();
    }, 20);
  }

  function changed() {
    render();
    if (game.isComplete()) win(); else save();
  }

  function win() {
    tickElapsed();
    finished = true;
    running = false;
    clearSave();
    render();
    $("winText").textContent = "You solved the " + game.difficulty + " puzzle in " + fmtTime(game.elapsed) + ".";
    $("overlay").hidden = false;
  }

  // ---------- input ----------
  function enter(d) {
    if (finished) return;
    if (game.given[sel]) { setStatus("That cell is part of the puzzle."); return; }
    let ok;
    if (notesMode) {
      ok = game.toggleNote(sel, d);
      if (!ok) setStatus("Erase the number first to add notes here.");
    } else {
      ok = game.setNumber(sel, d);
    }
    if (ok) { setStatus(""); changed(); }
  }

  function erase() {
    if (finished) return;
    if (game.erase(sel)) changed();
  }

  function toggleNotes() {
    notesMode = !notesMode;
    const b = $("notesBtn");
    b.classList.toggle("on", notesMode);
    b.querySelector("b").textContent = notesMode ? "ON" : "OFF";
    setStatus(notesMode ? "Notes mode: digits become pencil notes." : "");
  }

  function undo() { if (!finished && game.undo()) changed(); }
  function redo() { if (!finished && game.redo()) changed(); }

  boardEl.addEventListener("pointerdown", function (e) {
    const cell = e.target.closest(".cell");
    if (cell) { sel = Number(cell.dataset.i); render(); }
  });
  $("notesBtn").addEventListener("click", toggleNotes);
  $("eraseBtn").addEventListener("click", erase);
  $("undoBtn").addEventListener("click", undo);
  $("redoBtn").addEventListener("click", redo);
  $("newBtn").addEventListener("click", function () { this.blur(); newGame(); });
  $("level").addEventListener("change", function () { this.blur(); });
  $("winNew").addEventListener("click", function () { $("overlay").hidden = true; newGame(); });

  // Desktop keyboard support (handy for testing on a computer).
  document.addEventListener("keydown", function (e) {
    if (!game || e.target.tagName === "SELECT") return;
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if (k >= "1" && k <= "9") enter(Number(k));
    else if (k === "0" || k === "Backspace" || k === "Delete") erase();
    else if (k === "n" || k === "N") toggleNotes();
    else if (k.startsWith("Arrow")) {
      e.preventDefault();
      let r = (sel / 9) | 0, c = sel % 9;
      if (k === "ArrowUp") r = Math.max(0, r - 1);
      if (k === "ArrowDown") r = Math.min(8, r + 1);
      if (k === "ArrowLeft") c = Math.max(0, c - 1);
      if (k === "ArrowRight") c = Math.min(8, c + 1);
      sel = r * 9 + c;
      render();
    }
  });

  // ---------- timer and lifecycle ----------
  setInterval(function () {
    tickElapsed();
    if (game) $("timer").textContent = fmtTime(game.elapsed);
  }, 500);

  document.addEventListener("visibilitychange", function () {
    if (!game) return;
    if (document.hidden) {
      tickElapsed();
      running = false;
      if (!finished) save();
    } else {
      lastTick = Date.now();
      running = !finished;
    }
  });
  window.addEventListener("pagehide", function () { if (game && !finished) save(); });

  // ---------- start up ----------
  function start() {
    let restored = false;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const g = GameState.fromJSON(JSON.parse(raw));
        if (!g.isComplete()) {
          loadGame(g);
          setStatus("Saved game restored.");
          restored = true;
        }
      }
    } catch (e) { /* corrupt or unavailable save: start fresh */ }
    if (!restored) newGame();
  }

  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () { /* needs https; ignore */ });
    });
  }
  start();
})();
