/*
 * Code completion (decision D-065): while a name is typed in the code, a list under it offers
 * the names that fit there. Which ones fit is the simulator's answer (offline/cc/names.js);
 * this module shows them, narrows the list down with each letter, and puts the chosen one in
 * the code.
 *
 * It must never get in the way of typing: the list takes only the keys that move in it, Tab and
 * Enter do their usual work when the word is already complete, and Esc closes the list until
 * the next word.
 *
 * Original project code.
 */

/** Letters of a name before the list opens by itself; after "->" and "." it opens at once. */
const OPENS_AFTER = 2;
/** So many letters are also looked for further on in a name (`enable` in NVIC_EnableIRQ); in a struct's members, any number. */
const LOOKS_INSIDE_AFTER = 3;
const PAGE = 8;

/** The mark before a name, by its kind. */
const MARKS = { function: "ƒ", handler: "ƒ", variable: "x", constant: "#", type: "T", keyword: "k", peripheral: "P", register: "R", field: "." };

const isMember = ({ kind }) => kind === "register" || kind === "field";

/**
 * The word at `caret`: where it starts, what is typed of it, and what follows the caret. `after`: "->" or "." before it.
 * Null where no name can be: in a number.
 */
export function wordAt(text, caret) {
  let start = caret;
  while (start > 0 && /\w/.test(text[start - 1])) {
    start--;
  }
  const typed = text.slice(start, caret);
  if (/^\d/.test(typed)) {
    return null;
  }
  const rest = /^\w*/.exec(text.slice(caret, caret + 200))[0];
  const after = /(?:->|[\w)\]]\.)$/.exec(text.slice(Math.max(0, start - 2), start))?.[0].replace(/^[\w)\]]/, "") ?? "";
  return { start, typed, rest, after };
}

/** Where a name has the letters `small`: at its start, at the start of a part of it (NVIC_EnableIRQ), or `anywhere`. */
function placeIn(name, small, anywhere) {
  const letters = name.toLowerCase();
  const startsPart = (at) => name[at - 1] === "_" || (/[a-z]/.test(name[at - 1]) && /[A-Z]/.test(name[at]));
  let at = letters.indexOf(small);
  while (at > 0 && !anywhere && !startsPart(at)) {
    at = letters.indexOf(small, at + 1);
  }
  return at;
}

/**
 * The names that fit what is typed, the best first: the word itself, names that begin with it, those that do in other
 * capitals, those that have it further on, and what is not simulated. [{ entry, at }], `at` where the typed letters are.
 */
export function matching(names, typed) {
  const small = typed.toLowerCase();
  const [same, begins, otherCapitals, further, notSimulated] = [[], [], [], [], []];
  for (const entry of names) {
    const { name, simulated } = entry;
    const member = isMember(entry); // of SYSCTL, `gpio` finds RCGCGPIO
    const at = placeIn(name, small, member);
    if (at < 0 || (at > 0 && !member && typed.length < LOOKS_INSIDE_AFTER) || (name.startsWith("_") && !member && !typed.startsWith("_"))) {
      continue; // names like __WFI only when they are asked for
    }
    const group = name === typed ? same : simulated === false ? notSimulated : at > 0 ? further : name.startsWith(typed) ? begins : otherCapitals;
    group.push({ entry, at });
  }
  return [...same, ...begins, ...otherCapitals, ...(same.length ? [] : further), ...notSimulated];
}

/**
 * Where the place before the character at `offset` is drawn: { left, top, bottom } in the window, or null.
 * The coloured copy `layer` has the same characters as the editor.
 */
function placeOf(layer, offset, text) {
  const document = layer.ownerDocument;
  const lineEnd = text[offset] === undefined || text[offset] === "\n"; // it is not drawn: the place after the one before it
  const at = lineEnd && offset > 0 && text[offset - 1] !== "\n" ? offset - 1 : offset;
  const walker = document.createTreeWalker(layer, 4 /* NodeFilter.SHOW_TEXT */);
  let from = 0;
  let node = walker.nextNode();
  while (node && from + node.data.length <= at) {
    from += node.data.length;
    node = walker.nextNode();
  }
  if (!node) {
    return null;
  }
  const range = document.createRange();
  range.setStart(node, at - from);
  range.setEnd(node, at - from + 1);
  const { left, right, top, bottom } = range.getBoundingClientRect();
  return { left: at < offset ? right : left, top, bottom };
}

export class CodeCompletion {
  /** The word that is being written, with the names that fit there: { start, names }, or null. */
  #word = null;
  /** Where the simulator is being asked about; its answer is out of date when this has changed. */
  #asked = null;
  /** The word that the list was closed for (Esc): its start. */
  #left = null;
  #shown = [];
  /** The names in the list when it was placed. While it only loses some of them, it stays where it is. */
  #placed = new Set();
  #selected = 0;
  #scrolled = false;
  #picking = false;
  /** The letters that the last pick replaced: [start, end]. */
  #replaced = [];
  #ready = false;

  /**
   * `editor`: the textarea; `layer`: the coloured copy of its code; `box`: the element of the list; `offers()`: whether
   * there is a list for this code; `ask(offset)`: a promise of the names that fit at a place in it.
   */
  constructor({ editor, layer, box, offers, ask }) {
    Object.assign(this, { editor, layer, box, offers, ask });
    editor.addEventListener("input", (event) => this.#edited(event));
    editor.addEventListener("keydown", (event) => this.#key(event));
    editor.addEventListener("focus", () => this.#prepare());
    for (const gone of ["blur", "compositionstart"]) {
      editor.addEventListener(gone, () => this.close());
    }
    const window = editor.ownerDocument.defaultView;
    window.addEventListener("resize", () => this.close());
    window.addEventListener("scroll", ({ target }) => {
      if (target === box) {
        this.#scrolled = true;
      } else {
        this.#place();
      }
    }, true);
    window.addEventListener("pointerdown", ({ target }) => box.contains(target) || this.close(), true);
    box.addEventListener("pointerdown", (event) => event.preventDefault()); // the editor keeps the keyboard
    box.addEventListener("click", (event) => {
      const row = event.target.closest("[role=option]");
      if (row) {
        this.#pick([...box.children].indexOf(row));
      }
    });
  }

  /** The first question takes longer, as the headers that the code includes are read for it: it is asked before the first word. */
  #prepare() {
    if (!this.#ready && this.offers()) {
      this.#ready = true;
      this.editor.setAttribute("aria-autocomplete", "list");
      this.editor.setAttribute("aria-controls", this.box.id);
      this.#drawn().then(() => this.ask(this.editor.value.length)).catch(() => {});
    }
  }

  /** When the page has drawn what was typed. The answer is worked out after that, so it never holds up a letter. */
  #drawn() {
    const window = this.editor.ownerDocument.defaultView;
    return new Promise((resolve) => { window.requestAnimationFrame(() => window.setTimeout(resolve)); });
  }

  get open() {
    return !this.box.hidden;
  }

  close() {
    this.#word = null;
    this.#asked = null;
    this.#hide();
  }

  #hide() {
    this.#shown = [];
    this.box.hidden = true;
    this.box.style.minWidth = "";
    this.editor.removeAttribute("aria-activedescendant");
  }

  /** The word at the cursor, or null while something is selected. */
  #current() {
    const { value, selectionStart, selectionEnd } = this.editor;
    return selectionStart === selectionEnd ? wordAt(value, selectionStart) : null;
  }

  #edited({ inputType, isComposing }) {
    if (this.#picking) {
      return;
    }
    const { editor } = this;
    const [start, end] = this.#replaced;
    if (inputType === "historyUndo" && editor.selectionStart === start && editor.selectionEnd === end) {
      editor.setSelectionRange(end, end); // the letters are back, and selected: the next key would replace them
    }
    const word = this.#current();
    const typing = inputType === "insertText";
    if (!word || isComposing || !(typing || inputType === "deleteContentBackward")) {
      this.close();
      return;
    }
    if (word.start !== this.#left || !word.typed) {
      this.#left = null; // another word
    }
    if (word.start === this.#word?.start && (word.typed || word.after)) {
      this.#show(word);
      return;
    }
    if (word.start === this.#asked && word.typed) {
      return; // the answer is on its way
    }
    this.close();
    const enough = word.typed.length >= (word.after ? 0 : OPENS_AFTER);
    if (typing && enough && !word.rest && this.#left === null && this.offers()) {
      this.#open(word);
    }
  }

  /** Asks for the names that fit where a word begins, and shows them. */
  async #open({ start }) {
    this.#asked = start;
    await this.#drawn();
    const names = this.#asked === start ? await this.ask(start).catch(() => []) : [];
    if (this.#asked !== start) {
      return; // the word is finished, or given up
    }
    this.#asked = null;
    const word = this.#current(); // more may be typed meanwhile
    if (names.length && word?.start === start) {
      this.#word = { start, names };
      this.#show(word);
    }
  }

  /** The names that fit what is typed now. Nothing to choose from: no list, but another letter can bring it back. */
  #show({ typed }) {
    const shown = matching(this.#word.names, typed);
    if (!shown.length || (shown.length === 1 && shown[0].entry.name === typed)) {
      this.#hide();
      return;
    }
    const { box } = this;
    this.#shown = shown;
    box.replaceChildren(...shown.map((match, n) => this.#row(match, typed.length, n)));
    this.#select(0);
    if (box.hidden || shown.some(({ entry }) => !this.#placed.has(entry))) {
      box.hidden = false;
      this.#placed = new Set(shown.map(({ entry }) => entry));
      this.#place();
    }
    if (this.#scrolled) {
      box.scrollTop = 0;
      this.#scrolled = false;
    }
  }

  #row({ entry: { name, kind, detail, simulated }, at }, length, n) {
    const document = this.box.ownerDocument;
    const part = (tag, className, ...content) => {
      const element = document.createElement(tag);
      element.className = className;
      element.append(...content);
      return element;
    };
    const mark = part("span", "completion-mark", MARKS[kind]);
    mark.setAttribute("aria-hidden", "true");
    const letters = document.createElement("b");
    letters.textContent = name.slice(at, at + length);
    const row = part("div", "completion", mark,
      part("span", "completion-name", name.slice(0, at), letters, name.slice(at + length)),
      part("span", "completion-detail", simulated === false ? "not simulated" : detail));
    row.id = `${this.box.id}-${n}`;
    row.dataset.kind = kind;
    row.classList.toggle("not-simulated", simulated === false);
    row.setAttribute("role", "option");
    row.setAttribute("aria-selected", "false");
    return row;
  }

  #select(n) {
    const { children } = this.box;
    children[this.#selected]?.setAttribute("aria-selected", "false");
    this.#selected = n;
    children[n].setAttribute("aria-selected", "true");
    this.editor.setAttribute("aria-activedescendant", children[n].id);
  }

  /** Scrolls the list as far as the chosen name needs. */
  #reveal() {
    const { box } = this;
    const { offsetTop, offsetHeight } = box.children[this.#selected];
    box.scrollTop = Math.min(offsetTop, Math.max(box.scrollTop, offsetTop + offsetHeight - box.clientHeight));
    this.#scrolled = true;
  }

  /**
   * Under the line of the word, or over it where there is no room, and inside the window; closed when the line is out of
   * sight. The browser lays out all the code for this, which takes its time in a long file: not for every letter.
   */
  #place() {
    if (!this.open) {
      return;
    }
    const { editor, layer, box } = this;
    layer.scrollTop = editor.scrollTop; // the copy follows the editor at its next scroll event
    layer.scrollLeft = editor.scrollLeft;
    const word = placeOf(layer, this.#word.start, editor.value);
    const view = editor.getBoundingClientRect();
    if (!word || word.bottom < view.top || word.top > view.bottom) {
      this.close();
      return;
    }
    const { width, height } = box.getBoundingClientRect();
    const { innerWidth, innerHeight } = editor.ownerDocument.defaultView;
    const above = word.bottom + height + 4 > innerHeight && word.top > innerHeight - word.bottom;
    Object.assign(box.style, {
      minWidth: `${width}px`, // no narrower while it is open
      left: `${Math.max(8, Math.min(word.left, innerWidth - width - 8))}px`,
      top: above ? "auto" : `${word.bottom + 2}px`,
      bottom: above ? `${innerHeight - word.top + 2}px` : "auto",
    });
  }

  #key(event) {
    const { key, ctrlKey, shiftKey, altKey, metaKey } = event;
    const alone = !ctrlKey && !shiftKey && !altKey && !metaKey;
    if (ctrlKey && !shiftKey && !altKey && !metaKey && event.code === "Space") {
      const word = this.#current();
      this.close();
      if (word && this.offers()) {
        this.#left = null;
        this.#open(word);
        event.preventDefault();
      }
      return;
    }
    if (!this.open || ["Control", "Shift", "Alt", "AltGraph", "Meta", "CapsLock"].includes(key)) {
      return;
    }
    const last = this.#shown.length - 1;
    const steps = {
      ArrowDown: this.#selected === last ? 0 : this.#selected + 1,
      ArrowUp: this.#selected === 0 ? last : this.#selected - 1,
      PageDown: Math.min(last, this.#selected + PAGE),
      PageUp: Math.max(0, this.#selected - PAGE),
    };
    if (alone && Object.hasOwn(steps, key)) {
      this.#select(steps[key]);
      this.#reveal();
    } else if (alone && key === "Escape") {
      this.#left = this.#word.start;
      this.close();
    } else if (alone && (key === "Tab" || key === "Enter") && !this.#complete()) {
      this.#pick(this.#selected);
    } else {
      if ((key.length > 1 && key !== "Backspace") || ctrlKey || altKey || metaKey) {
        this.close(); // another key, such as Home or F9, or a shortcut: it does what it does without a list
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation(); // the editor's own Tab, and the page's Esc
  }

  /** Whether the chosen name is already written. */
  #complete() {
    const { typed, rest } = this.#current();
    return !rest && this.#shown[this.#selected].entry.name === typed;
  }

  /** Puts a name in place of the word, as typing does: Undo takes it back in one step. */
  #pick(n) {
    const { editor } = this;
    const { name } = this.#shown[n].entry;
    const { start, typed, rest } = this.#current();
    const end = start + typed.length + rest.length;
    this.close();
    this.#replaced = [start, end];
    this.#picking = true;
    editor.focus();
    editor.setSelectionRange(start, end);
    if (!editor.ownerDocument.execCommand("insertText", false, name)) {
      editor.setRangeText(name, start, end, "end");
      editor.dispatchEvent(new Event("input"));
    }
    this.#picking = false;
  }
}
