/*
 * TM4C123 Simulator — the Serial terminal: what PuTTY would show, and what it sends.
 *
 * Original project code. The screen follows PuTTY's defaults for a serial
 * session, which the ENCS4110 UART lab uses: a carriage return (\r) goes back
 * to the start of the line and a line feed (\n) goes down one line without
 * going back (so "\r\n" starts a new line), a backspace moves left without
 * erasing (so "\b \b" erases) while 0x7F erases the character before the
 * cursor, text is UTF-8, and a few ANSI escape sequences clear the screen or a
 * line and move the cursor. Keys are sent as PuTTY sends
 * them: Enter as \r, Backspace as 0x7F, the arrow keys as ESC [ A to D, and
 * typed or pasted text as UTF-8 with each line break as \r. Each key is sent
 * at once; what a Backspace deletes is up to the program that reads it.
 */

/** Lines kept; the oldest go first. */
export const MAX_LINES = 2000;
/** Rows of the screen that ESC [ H counts from: PuTTY's default window. */
const SCREEN_ROWS = 24;
const REPLACEMENT = "\uFFFD";

export class TerminalScreen {
  constructor() {
    this.clear();
  }

  clear() {
    this.lines = [[]];
    this.row = 0;
    this.col = 0;
    this.top = 0; // the first row ESC [ H counts from
    this.escape = null; // the escape sequence being read
    this.utf8 = null; // { need, code } while a multi-byte character comes in
    this.typed = 0; // characters before the cursor that echo() showed
  }

  get empty() {
    return this.lines.length === 1 && this.lines[0].length === 0;
  }

  /** The lines as text, with trailing spaces kept where the cursor put them. */
  text() {
    return this.lines.map((line) => line.join("")).join("\n");
  }

  /**
   * Local echo: shows bytes as they are typed. Backspace erases the character
   * before the cursor if it was typed too: never the board's text, so not
   * past Enter, an arrow key or output that came in between.
   */
  echo(bytes) {
    const escape = bytes.indexOf(0x1B);
    let { typed } = this;
    for (const byte of escape < 0 ? bytes : bytes.slice(0, escape)) {
      if (byte === 0x7F) {
        if (typed > 0) {
          typed--;
          this.write([byte]); // which erases it
        }
        continue;
      }
      this.write([byte]);
      if (byte < 0x20) {
        typed = 0;
      } else if ((byte & 0xC0) !== 0x80) { // not the rest of a multi-byte character
        typed++;
      }
    }
    if (escape >= 0) {
      this.write(bytes.slice(escape).filter((byte) => byte !== 0x7F)); // from there on, a Backspace erases nothing
      typed = 0;
    }
    this.typed = typed;
  }

  /** Feeds bytes received from the board. */
  write(bytes) {
    this.typed = 0;
    for (const byte of bytes) {
      if (this.utf8 && (byte & 0xC0) !== 0x80) {
        this.utf8 = null;
        this.put(REPLACEMENT); // an incomplete character, then something else
      }
      if (this.utf8) {
        this.utf8.code = (this.utf8.code << 6) | (byte & 0x3F);
        if (--this.utf8.need === 0) {
          const { code, min } = this.utf8;
          this.utf8 = null;
          this.put(code < min || code > 0x10FFFF || (code >= 0xD800 && code <= 0xDFFF) ? REPLACEMENT : String.fromCodePoint(code));
        }
      } else if (this.escape) {
        this.readEscape(byte);
      } else if (byte >= 0x80) {
        this.startUtf8(byte);
      } else {
        this.control(byte);
      }
    }
  }

  startUtf8(byte) {
    if (byte >= 0xC2 && byte <= 0xDF) {
      this.utf8 = { need: 1, code: byte & 0x1F, min: 0x80 };
    } else if (byte >= 0xE0 && byte <= 0xEF) {
      this.utf8 = { need: 2, code: byte & 0x0F, min: 0x800 };
    } else if (byte >= 0xF0 && byte <= 0xF4) {
      this.utf8 = { need: 3, code: byte & 0x07, min: 0x10000 };
    } else {
      this.put(REPLACEMENT); // not UTF-8: a byte from a garbled line, for example
    }
  }

  control(byte) {
    switch (byte) {
    case 0x0D: // \r
      this.col = 0;
      return;
    case 0x0A: // \n: down, same column
    case 0x0B:
    case 0x0C:
      this.down();
      return;
    case 0x08: // \b
      this.col = Math.max(0, this.col - 1);
      return;
    case 0x09: // \t
      this.col = (Math.floor(this.col / 8) + 1) * 8;
      return;
    case 0x1B:
      this.escape = { csi: false, params: "" };
      return;
    case 0x7F: // DEL, what the Backspace key sends: a program that sends the key back erases with it
      this.col = Math.max(0, this.col - 1);
      this.blank(this.col, this.col + 1);
      return;
    default:
      if (byte >= 0x20) {
        this.put(String.fromCharCode(byte));
      } // other control characters (BEL, NUL, ...) show nothing
    }
  }

  readEscape(byte) {
    const escape = this.escape;
    if (!escape.csi) {
      if (byte === 0x5B) { // ESC [
        escape.csi = true;
      } else {
        this.escape = null; // a two-byte sequence: nothing to show
      }
      return;
    }
    if (byte >= 0x40 && byte <= 0x7E) {
      this.escape = null;
      this.csi(String.fromCharCode(byte), escape.params);
    } else if (escape.params.length < 32) {
      escape.params += String.fromCharCode(byte);
    } else {
      this.escape = null;
    }
  }

  csi(final, params) {
    const numbers = params.split(";").map((p) => Number.parseInt(p, 10));
    const n = (index, fallback) => (Number.isFinite(numbers[index]) ? numbers[index] : fallback);
    switch (final) {
    case "A": this.row = Math.max(this.top, this.row - Math.max(1, n(0, 1))); break;
    case "B":
      for (let k = Math.max(1, n(0, 1)); k > 0; k--) {
        this.down();
      }
      break;
    case "C": this.col += Math.max(1, n(0, 1)); break;
    case "D": this.col = Math.max(0, this.col - Math.max(1, n(0, 1))); break;
    case "H":
    case "f": {
      this.top = Math.max(0, this.lines.length - SCREEN_ROWS);
      const row = this.top + Math.max(1, n(0, 1)) - 1;
      while (this.lines.length <= row) {
        this.lines.push([]);
      }
      this.row = row;
      this.col = Math.max(1, n(1, 1)) - 1;
      break;
    }
    case "J":
      if (n(0, 0) === 2 || n(0, 0) === 3) {
        const [row, col] = [this.row - this.top, this.col];
        this.clear();
        while (this.lines.length <= row) {
          this.lines.push([]);
        }
        this.row = row;
        this.col = col;
      } else if (n(0, 0) === 0) {
        this.lines[this.row].length = Math.min(this.lines[this.row].length, this.col);
        this.lines.length = this.row + 1;
      } else {
        for (let r = this.top; r < this.row; r++) {
          this.lines[r] = [];
        }
        this.blank(0, this.col + 1);
      }
      break;
    case "K":
      if (n(0, 0) === 0) {
        this.lines[this.row].length = Math.min(this.lines[this.row].length, this.col);
      } else if (n(0, 0) === 1) {
        this.blank(0, this.col + 1);
      } else {
        this.lines[this.row] = [];
      }
      break;
    default:
      break; // colours (m) and the rest: nothing to change in plain text
    }
  }

  blank(from, to) {
    const line = this.lines[this.row];
    for (let c = from; c < Math.min(to, line.length); c++) {
      line[c] = " ";
    }
  }

  put(char) {
    const line = this.lines[this.row];
    while (line.length < this.col) {
      line.push(" ");
    }
    line[this.col] = char;
    this.col++;
  }

  down() {
    this.row++;
    if (this.row >= this.lines.length) {
      this.lines.push([]);
    }
    const extra = this.lines.length - MAX_LINES;
    if (extra > 0) {
      this.lines.splice(0, extra);
      this.row -= extra;
      this.top = Math.max(0, this.top - extra);
    }
  }
}

const encoder = new TextEncoder();

/**
 * The bytes PuTTY sends for a key that does not type text (Enter, Backspace,
 * the arrows, ...), or null: text keys come as text (textBytes), and Tab,
 * shortcuts and modifier keys stay with the page.
 */
export function keyBytes({ key, ctrlKey = false, altKey = false, metaKey = false }) {
  if (ctrlKey || altKey || metaKey) {
    return null; // Ctrl and Alt keys stay with the page (Ctrl+Enter runs, Ctrl+C copies, ...)
  }
  switch (key) {
  case "Enter": return [0x0D];
  case "Backspace": return [0x7F];
  case "Escape": return [0x1B];
  case "ArrowUp": return [0x1B, 0x5B, 0x41];
  case "ArrowDown": return [0x1B, 0x5B, 0x42];
  case "ArrowRight": return [0x1B, 0x5B, 0x43];
  case "ArrowLeft": return [0x1B, 0x5B, 0x44];
  case "Home": return [0x1B, 0x5B, 0x31, 0x7E];
  case "Insert": return [0x1B, 0x5B, 0x32, 0x7E];
  case "Delete": return [0x1B, 0x5B, 0x33, 0x7E];
  case "End": return [0x1B, 0x5B, 0x34, 0x7E];
  case "PageUp": return [0x1B, 0x5B, 0x35, 0x7E];
  case "PageDown": return [0x1B, 0x5B, 0x36, 0x7E];
  default:
    return null;
  }
}

/** The bytes PuTTY sends for typed or pasted text: UTF-8, with each line break sent as Enter (\r). */
export function textBytes(text) {
  return [...encoder.encode(text.replace(/\r\n?|\n/g, "\r"))];
}

/** "115,200" */
export function formatBaud(baud) {
  return Math.round(baud).toLocaleString("en-US");
}

/**
 * Whether the board's UART and the terminal can understand each other: the
 * board's configuration (a uart-configured event) against the terminal's
 * baud rate, the terminal being 8N1. Returns null when they match, else what
 * differs, in words.
 */
export function settingsMismatch(board, terminalBaud, rates = []) {
  const problems = [];
  if (board.baud && Math.abs(board.baud / terminalBaud - 1) > 0.02) {
    const near = rates.find((rate) => Math.abs(board.baud / rate - 1) <= 0.02);
    problems.push(`terminal at ${formatBaud(terminalBaud)}${near ? ` (set Baud to ${formatBaud(near)})` : ""}`);
  }
  if (board.format !== "8N1") {
    problems.push("the terminal reads 8N1");
  }
  return problems.length ? problems.join(", and ") : null;
}
