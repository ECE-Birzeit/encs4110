#!/usr/bin/env python3
"""Printable PDFs of the reference Lab Notes, in the lab manual's style.

    python3 scripts/extras-pdf/notes.py               # all of them
    python3 scripts/extras-pdf/notes.py timer-maths   # one

Reads notes/<slug>.md and writes public/notes/encs4110_<slug>.pdf, which the note links to
near its top. Rerun it after editing one of these notes. The "Check yourself" quiz at the
end of a page is left out; collapsed boxes (::: details) print open, under a bold heading.

Uses the same converter, preamble and tools as build.py (pandoc, tectonic, rsvg-convert).
"""
import importlib.util, re, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
_spec = importlib.util.spec_from_file_location('extras_pdf', HERE / 'build.py')
ex = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(ex)

SLUGS = ['assembly', 'bit-operations', 'c-library', 'timer-maths']

TEMPLATE = r"""\documentclass[11pt,a4paper,oneside]{scrreprt}
\input{preamble}
\providecommand{\pandocbounded}[1]{#1}
\providecommand{\passthrough}[1]{#1}
\setcounter{secnumdepth}{0}
\begin{document}
\thispagestyle{plain}
\noindent\includegraphics[height=1.3cm]{birzeit-logo.png}\hfill
\begin{minipage}[b]{.5\textwidth}\raggedleft\small \COURSENUM\;--\;\COURSENAME\\ Lab Notes\end{minipage}

\vspace{0.8cm}
{\noindent\Huge\bfseries <<TITLE>>\par}
\vspace{0.4cm}
{\noindent\large <<DESCRIPTION>>\par}
\vspace{0.6cm}

<<BODY>>
\end{document}
"""


def field(page: str, key: str) -> str:
    return re.search(rf'^{key}: "(.+)"$', page, re.M).group(1)


def text_symbols(md: str) -> str:
    """Characters the PDF's text font lacks, as LaTeX math (prose only: code has none of them)."""
    for ch, tex in (('\u2265', r'$\geq$'), ('\u2264', r'$\leq$'), ('\u2192', r'$\rightarrow$'),
                    ('\u00d7', r'$\times$'), ('\u00b5', r'$\mu$'), ('\u03c0', r'$\pi$')):
        md = md.replace(ch, tex)
    md = md.replace('\\|', 'PIPExPIPE')                      # An escaped | in a table cell
    return re.sub(r'<sup>([^<]+)</sup>', r'$^{\1}$', md)


def plain(tex: str) -> str:
    """Roughly the printed text of a LaTeX table cell, to measure it."""
    tex = re.sub(r'\\lstinline(.)(.*?)\1', r'\2', tex)
    tex = re.sub(r'\\[a-zA-Z]+\*?', '', tex)
    return re.sub(r'[{}$]', '', tex).strip()


def fit_tables(tex: str) -> str:
    """A table too wide for the page gets paragraph columns, each as wide as its text needs."""
    def fix(m):
        cols, body = m.group(1).split(), m.group(2)
        rows = [r for r in body.split('\\\\') if '&' in r]
        cells = [[plain(c) for c in r.split('&')] for r in rows]
        width = [max((len(r[i]) for r in cells if i < len(r)), default=1) for i in range(len(cols))]
        if sum(width) + 3 * len(cols) <= 95:
            return m.group(0)
        share = [max(w, 6) for w in width]
        spec = ' '.join(f'>{{\\raggedright\\arraybackslash}}p{{{0.92 * w / sum(share):.3f}\\linewidth}}' for w in share)
        return f'\\begin{{tabular}}{{{spec}}}{body}\\end{{tabular}}'
    return re.sub(r'\\begin\{tabular\}\{([l ]+)\}(.*?)\\end\{tabular\}', fix, tex, flags=re.S)


def build(slug: str):
    page = (ROOT / 'notes' / f'{slug}.md').read_text()
    title, description = field(page, 'title'), field(page, 'description')
    body = page[page.index('\n---\n', 4) + 5:].lstrip('\n')
    body = body.split('\n## Check yourself', 1)[0]
    out = ROOT / 'public' / 'notes' / f'encs4110_{slug}.pdf'
    body = re.sub(r'^Printable version:.*\n\n', '', body, flags=re.M)
    body = text_symbols(body)
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        tex = ex.pandoc_latex(ex.prepare(body, tmp))
        # The notes' ## headings come out as \subsection: make them sections
        tex = (tex.replace('\\subsubsection', '\\SUBSUB').replace('\\subsection', '\\section')
                  .replace('\\SUBSUB', '\\subsection'))
        tex = tex.replace('\\begin{lstlisting}[language=asm]', '\\begin{lstlisting}[language={[ARM]Assembler}]')
        tex = re.sub(r'\\href\{(/[^}]*)\}\{([^}]*)\}', r'\2', tex)    # Site-relative links: keep the words
        tex = fit_tables(tex).replace('PIPExPIPE', '|')
        doc = (TEMPLATE.replace('<<TITLE>>', ex.latex_escape(title))
               .replace('<<DESCRIPTION>>', ex.pandoc_latex(text_symbols(description)).strip())
               .replace('<<BODY>>', tex))
        (tmp / 'main.tex').write_text(doc)
        shutil.copy(HERE / 'preamble.tex', tmp)
        shutil.copy(HERE / 'birzeit-logo.png', tmp)
        r = subprocess.run(['tectonic', '-X', 'compile', '--keep-logs', 'main.tex'], cwd=tmp,
                           capture_output=True, text=True)
        log = (tmp / 'main.log').read_text(errors='ignore') if (tmp / 'main.log').exists() else ''
        missing = sorted(set(re.findall(r'Missing character: There is no (.) ', log)))
        if missing:
            print(f'{slug}: missing glyphs: {" ".join(missing)}')
        if r.returncode != 0:
            (HERE / f'failed-{slug}.tex').write_text(doc)
            sys.exit(f'{slug}: tectonic failed (source saved as scripts/extras-pdf/failed-{slug}.tex)\n{r.stderr[-3000:]}')
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(tmp / 'main.pdf', out)
    print(f'{slug}: {out.relative_to(ROOT)}')


if __name__ == '__main__':
    for s in (sys.argv[1:] or SLUGS):
        build(s)
