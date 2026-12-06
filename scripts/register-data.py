"""Register reference for the hover cards in code listings, read from the local datasheet copy.

    pdftotext -layout public/datasheets/tm4c123gh6pm.pdf /tmp/ds.txt
    python3 scripts/register-data.py /tmp/ds.txt > public/registers.json

Each register's section starts with "Register 4: GPTM Control (GPTMCTL), offset 0x00C" and holds its
base addresses ("16/32-bit Timer 0 base: 0x4003.0000"), "Type RW, reset 0x0000.0000", and the
Bit/Field table: bits, name, type, reset and a description, which often has a Value/Description list.
The output, per mnemonic:

    t title, s what it does (the first sentences of the section), o offset, a access type,
    r reset, p page, b [[base label, base address]],
    f [[hi, lo, name, type, reset, what it is, [[value, meaning]] or a sentence,
       and with a value list, the sentence that leads into it ("A read of this register returns…")]]

Reserved fields keep only their bits. Hand edits in register-overrides.json replace the wording of
cards that repeat themselves (GPIOLOCK, RCGCGPIO). Printed page numbers equal PDF page indexes (front matter
ends at page 44, as in datasheet-pages.py).
"""
import json
import re
import sys

HEAD = re.compile(r"^\s*Register \d+:\s+(.+?)\s+\(([A-Z][A-Za-z0-9_]+)\),\s+offset\s+(0x[0-9A-Fa-f]+)")
BASE = re.compile(r"^\s*(.+?) base:\s*0x([0-9A-Fa-f]{4})\.([0-9A-Fa-f]{4})")
BASE1 = re.compile(r"^\s*Base\s+0x([0-9A-Fa-f]{4})\.([0-9A-Fa-f]{4})")
TYPE = re.compile(r"^\s*Type\s+([A-Za-z0-9/\-]+),\s+reset\s+(\S+)")
ROW = re.compile(r"^(\s*)(\d+(?::\d+)?)\s{2,}(\S+)\s{2,}(RO|RW|WO|W1C|RW1C|R/W1C|RW1S|R/W|W1S|-)\s{2,}(\S+)\s+(\S.*)$")
VALHEAD = re.compile(r"^\s*Value\s+Description\s*$")
VAL = re.compile(r"^(\s*)(0x[0-9A-Fa-f]+|[0-9]+|-)\s{2,}(\S.*)$")
JUNK = re.compile(r"(June \d+, 2014|Texas Instruments-Production Data|Bit/Field\s+Name\s+Type|Tiva\S* TM4C123GH6PM Microcontroller)")


def short(text, n):
    """The first sentence or two that fit in n characters, else cut at a word"""
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= n:
        return text
    cut = re.match(r"(.{20,%d}[.])(\s|$)" % n, text)
    return cut.group(1) if cut else text[:n].rsplit(" ", 1)[0] + "…"


def read_lines(path):
    """Every line from the end of the table of contents on, with its page; wrapped headings joined"""
    lines = []
    for i, text in enumerate(open(path, encoding="utf-8").read().split("\f")):
        if i < 44:
            continue
        for ln in text.split("\n"):
            if lines and re.match(r"^\s*Register \d+:", lines[-1][1]) and not HEAD.match(lines[-1][1]) and ln.strip():
                lines[-1] = (lines[-1][0], lines[-1][1].rstrip() + " " + ln.strip())
                continue
            lines.append((i + 1, ln))
    return lines


def parse_section(body, page):
    reg = {"p": page, "b": [], "f": []}
    field, mode, col, sentence = None, None, 0, []

    def close():
        if field is not None and sentence:
            field.append(" ".join(sentence))

    for page_no, ln in body:
        if JUNK.search(ln) or ln.strip() in RUNHEADS:
            continue
        if not reg["f"]:
            b = BASE.match(ln)
            if b:
                reg["b"].append([b.group(1).strip(), "0x" + b.group(2) + b.group(3)])
                continue
            b = BASE1.match(ln)
            if b:
                reg["b"].append(["Base", "0x" + b.group(1) + b.group(2)])
                continue
            t = TYPE.match(ln)
            if t and "a" not in reg:
                reg["a"], reg["r"] = t.group(1), t.group(2)
                continue
        r = ROW.match(ln) if "a" in reg else None
        if r:
            close()
            bits = r.group(2).split(":")
            field = [int(bits[0]), int(bits[-1]), r.group(3), r.group(4), r.group(5), r.group(6).strip(), []]
            reg["f"].append(field)
            col, mode, sentence = len(ln) - len(r.group(6)), "desc", []
            continue
        if field is None or not ln.strip() or field[2].lower() == "reserved":
            continue
        if VALHEAD.match(ln):
            mode = "values"
            continue
        if mode == "values":
            v = VAL.match(ln)
            if v and abs(len(v.group(1)) - col) <= 4:
                field[6].append([v.group(2), v.group(3).strip()])
                continue
            if field[6] and len(ln) - len(ln.lstrip()) > col + 2 and not ln.strip().startswith("Note"):
                field[6][-1][1] += " " + ln.strip()
                continue
            mode = "done"
            continue
        if mode == "desc" and not field[6]:
            sentence.append(ln.strip())
    close()
    return reg


def tidy(reg):
    out = []
    for f in reg["f"]:
        if f[2].lower() == "reserved":
            out.append([f[0], f[1], "reserved"])
            continue
        item = [f[0], f[1], f[2], f[3], f[4], f[5]]
        text = f[7] if len(f) > 7 else ""
        text = re.sub(r"^The \S+ (values|bits?) (are|is) defined as follows:?\s*", "", text)
        text = re.sub(r"\.(?=[A-Z])", ". ", text)  # "access.A write" in the datasheet
        if f[6]:
            item.append([[v, short(d, 160)] for v, d in f[6][:8]])
            if text:
                item.append(short(text, 320))
        elif text:
            item.append(short(text, 220))
        out.append(item)
    reg["f"] = out
    return reg


RUNHEADS = set()


def apply_overrides(out):
    """Hand edits from register-overrides.json (next to this script), for cards that repeat themselves."""
    import os
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "register-overrides.json")
    for name, o in json.load(open(path)).items():
        if name.startswith("//"):
            continue
        reg = out[name]  # a KeyError here means the override names a register the parser lost
        for k in ("t", "s"):
            if k in o:
                reg[k] = o[k]
        for f in reg["f"]:
            fo = o.get("fields", {}).get(f[2])
            if not fo:
                continue
            f += [None] * (8 - len(f))
            if "what" in fo:
                f[5] = fo["what"]
            if "values" in fo:
                f[6] = fo["values"]
            if "lead" in fo:
                f[7] = fo["lead"]
            while f and f[-1] is None:
                f.pop()


def main():
    lines = read_lines(sys.argv[1])
    # A page's running header is its chapter name ("General-Purpose Timers"): the short lines that
    # repeat on dozens of pages
    seen = {}
    for _, ln in lines:
        t = ln.strip()
        if 3 < len(t) < 60 and not ROW.match(ln):
            seen[t] = seen.get(t, 0) + 1
    RUNHEADS.update(t for t, n in seen.items() if n >= 15 and not re.search(r"\d\s*$", t) and " " in t and t[0].isupper() and not t.endswith(".") and not t.startswith(("Type ", "Value", "Bit/Field")))
    heads = [k for k, (_, ln) in enumerate(lines) if HEAD.match(ln)]
    # Registers that share a layout are described once under a run of headings (EN0-EN3): each
    # name gets that section, with its own title and offset
    groups = []
    for k in heads:
        if groups and all(not lines[j][1].strip() for j in range(groups[-1][-1] + 1, k)):
            groups[-1].append(k)
        else:
            groups.append([k])
    ends = [g[0] for g in groups[1:]] + [len(lines)]
    out = {}
    for g, e in zip(groups, ends):
        page = lines[g[0]][0]
        reg = parse_section(lines[g[-1] + 1:e], page)
        if "a" not in reg:
            continue
        reg = tidy(reg)
        # What the register does: the section's first paragraph, before the register box
        para = []
        for _, ln in lines[g[-1] + 1:e]:
            t = ln.strip()
            if not t:
                if para:
                    break
                continue
            if BASE.match(ln) or BASE1.match(ln) or re.match(r"^\(?[A-Z][^()]*\([A-Z][A-Za-z0-9_]+\)$", t):
                break
            # A one-line note can come first ("This register can only be accessed from privileged mode")
            if t.startswith(("Note:", "Important:")):
                if para:
                    break
                continue
            para.append(t)
        if para:
            reg["s"] = short(re.sub(r"\s*\(see page \d+\)", "", " ".join(para)).replace("0x4C4F.434B", "0x4C4F434B"), 360)
        for k in g:
            m = HEAD.match(lines[k][1])
            title, name, offset = m.group(1), m.group(2), m.group(3)
            if name not in out:
                out[name] = dict(reg, t=title, o=offset)
    apply_overrides(out)
    json.dump(out, sys.stdout, separators=(",", ":"), sort_keys=True)
    print()


main()
