#!/usr/bin/env python3
"""Theory PDFs for the Extra Experiments, set like the lab manual's chapters.

    python3 scripts/extras-pdf/build.py          # all three
    python3 scripts/extras-pdf/build.py pwm      # one

Reads extras/theory/<slug>.md (the full Background, kept out of the site) plus the
Objectives and opening paragraph of extras/<slug>.md, and writes
public/extras/encs4110_<slug>.pdf, which the experiment's summary box links to.

The layout follows the manual (encs4110-manual, exp_standalone.tex and chapters/expNN.tex):
the same cover page; a chapter page with Learning Objectives and Experiment Overview;
"Theoretical Background" as section 1 with numbered subsections; registers as unnumbered
headings with a bytefield diagram and a numbered figure caption; booktabs tables; code in
the manual's listing style. The chapters are lettered A, B, C.

Needs pandoc, tectonic, and rsvg-convert (brew install pandoc tectonic librsvg).
preamble.tex is a copy of the manual's (xcolor loaded once, with both option sets, which
tectonic's XeTeX needs); the manual itself isn't touched.
"""
import re, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SLUGS = ['pwm', 'i2c-lcd', 'qei']
LETTER = {'pwm': 'A', 'i2c-lcd': 'B', 'qei': 'C'}

TEMPLATE = r"""\documentclass[11pt,a4paper,oneside]{scrreprt}
\input{preamble}
\providecommand{\pandocbounded}[1]{#1}
\providecommand{\passthrough}[1]{#1}
\renewcommand{\thechapter}{<<LETTER>>}
\begin{document}
\begin{titlepage}
  \thispagestyle{empty}
  \vspace*{1.2cm}
  \begin{center}
    \includegraphics[width=.80\textwidth]{birzeit-logo.png}

    \vspace{0.4cm}
    {\large \DEPARTMENT\par}
    {\large \COURSENUM\;--\;\COURSENAME\par}

    \vspace{2cm}
    {\Large\bfseries Extra Experiment <<LETTER>>\par}
    \vspace{0.8cm}
    {\Huge\bfseries <<TITLE>>\par}
    \vfill
  \end{center}
  \begin{flushleft}
    {\large \textbf{Date:} \MonthYear}
  \end{flushleft}
\end{titlepage}
\setcounter{chapter}{0}
\chapter{<<TITLE>>}

\section*{Learning Objectives}
After completing this experiment, you will be able to:
<<OBJECTIVES>>

\section*{Experiment Overview}
<<OVERVIEW>>

\newpage

\section{Theoretical Background}

<<BODY>>
\end{document}
"""


def pandoc_latex(md: str) -> str:
    tex = subprocess.run(
        ['pandoc', '--from', 'markdown+tex_math_dollars+pipe_tables+raw_attribute',
         '--to', 'latex', '--listings', '--wrap=preserve', '--lua-filter', str(HERE / 'tables.lua')],
        input=md, capture_output=True, text=True, check=True).stdout
    tex = tex.replace('\\begin{itemize}\n\\tightlist', '\\begin{itemize}[nosep]')
    tex = tex.replace('\\begin{enumerate}\n\\def\\labelenumi{\\arabic{enumi}.}\n\\tightlist', '\\begin{enumerate}[nosep]')
    tex = tex.replace('\\begin{lstlisting}[language=c]', '\\begin{lstlisting}[language=C]')
    return tex


def latex_escape(s: str) -> str:
    return s.replace('\\', '\\textbackslash{}').replace('_', '\\_').replace('&', '\\&').replace('%', '\\%').replace('#', '\\#')


def bytefield(rows, caption: str) -> str:
    """A register as the manual draws it: bits 31-16 on one line, 15-0 on the next."""
    def half(lo_edge: int) -> str:
        boxes = []
        for hi, lo, name in rows:
            h, l = min(hi, lo_edge + 15), max(lo, lo_edge)
            if h < l:
                continue
            width = h - l + 1
            label = latex_escape(name)
            size = '\\miniscule' if width == 1 else '\\tiny'
            if name.lower().startswith(('reserved', 'unused')):
                boxes.append(f'\\bitbox{{{width}}}[bgcolor=gray!10]{{\\tiny{{{label}}}}}')
            else:
                boxes.append(f'\\bitbox{{{width}}}{{{size}{{{label}}}}}')
        return ' & '.join(boxes)
    return ('```{=latex}\n\\begin{figure}[H]\n\\centering\n'
            '\\begin{bytefield}[endianness=big,bitwidth=\\widthof{\\tiny{~ENABL~}}]{16}\n'
            f'\\bitheader[lsb=16]{{16-31}} \\\\\n{half(16)} \\\\\n\\bitheader{{0-15}} \\\\\n{half(0)}\n'
            f'\\end{{bytefield}}\n\\caption{{{latex_escape(caption)}}}\n\\end{{figure}}\n```\n')


def registers(md: str) -> str:
    """'**Caption**' + a 'Bits | Field' table  ->  a bytefield figure with that caption."""
    pat = re.compile(r'(?:\*\*([^*\n]+)\*\*([^\n]*)\n\n)?\| Bits \| Field \|\n\| --- \| --- \|\n((?:\|[^\n]*\|\n)+)')
    def repl(m):
        caption = ((m.group(1) or '') + (m.group(2) or '')).strip()
        rows = []
        for line in m.group(3).strip().split('\n'):
            bits, name = [c.strip() for c in line.strip('|').split('|')]
            parts = re.split(r'[–:-]', bits)
            rows.append((int(parts[0]), int(parts[-1]), name))
        return bytefield(rows, caption)
    return pat.sub(repl, md)


def figures(md: str, tmp: Path) -> str:
    def figure(m):
        alt, src = m.group(1), m.group(2)
        svg = ROOT / 'public' / src.lstrip('/')
        pdf = tmp / (svg.stem + '.pdf')
        subprocess.run(['rsvg-convert', '-f', 'pdf', '-o', str(pdf), str(svg)], check=True)
        caption = re.split(r'[:.;]', alt)[0].strip()          # Short caption: the alt text's first clause
        return (f'```{{=latex}}\n\\begin{{figure}}[H]\n\\centering\n\\includegraphics[width=.85\\textwidth]{{{pdf.name}}}\n'
                f'\\caption{{{latex_escape(caption)}}}\n\\end{{figure}}\n```\n')
    return re.sub(r'!\[([^\]]*)\]\((/[^)]+\.svg)\)', figure, md)


def prepare(md: str, tmp: Path) -> str:
    md = md[md.index('\n') + 1:]                                # Drop the '# Title' line
    md = re.sub(r'^:::+ *\w+ *(.*)$', lambda m: f'**{m.group(1)}**\n' if m.group(1) else '', md, flags=re.M)
    md = re.sub(r'^:::+ *$', '', md, flags=re.M)
    md = registers(md)
    md = figures(md, tmp)
    md = re.sub(r'\[([^\]]+)\]\((?:#|/)[^)]*\)', r'\1', md)      # Links inside the site: keep the words
    md = md.replace('\u2212', '-').replace('k\u03a9', ' k$\\Omega$').replace('\u03a9', '$\\Omega$')
    # Register headings ("GPTMTAMR — Timer A Mode Register") are unnumbered, as in the manual
    md = re.sub(r'^(#{3,5}) (.+ — .+)$', r'\1 \2 {-}', md, flags=re.M)
    md = md.replace('\u2014', '---')                            # Em dash, as LaTeX writes it
    return md


def page_parts(slug: str):
    """Title, the Objectives list, and the opening paragraph, from the experiment's page."""
    page = (ROOT / 'extras' / f'{slug}.md').read_text()
    title = re.search(r'^title: "(.+)"$', page, re.M).group(1)
    body = page[page.index('\n---\n', 4) + 5:]
    overview = body.split('\n# ', 1)[1].split('\n\n', 2)[1]
    objectives = body.split('## Objectives\n', 1)[1].split('\n## ', 1)[0].strip()
    return title, objectives, overview


def build(slug: str):
    out = ROOT / 'public' / 'extras' / f'encs4110_{slug}.pdf'
    title, objectives, overview = page_parts(slug)
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        body = pandoc_latex(prepare((ROOT / 'extras' / 'theory' / f'{slug}.md').read_text(), tmp))
        # The theory's ### headings come out as \subsubsection (pandoc counts # as \section):
        # shift up one level so they sit directly under "Theoretical Background"
        body = (body.replace('\\subsubsection', '\\SUBSUB').replace('\\subsection', '\\SUB')
                    .replace('\\paragraph', '\\subsubsection').replace('\\SUBSUB', '\\subsection')
                    .replace('\\SUB', '\\section'))
        tex = (TEMPLATE.replace('<<LETTER>>', LETTER[slug]).replace('<<TITLE>>', title)
               .replace('<<OBJECTIVES>>', pandoc_latex(objectives.replace('\u2014', '---')).strip())
               .replace('<<OVERVIEW>>', pandoc_latex(re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', overview).replace('\u2014', '---')).strip())
               .replace('<<BODY>>', body))
        (tmp / 'main.tex').write_text(tex)
        shutil.copy(HERE / 'preamble.tex', tmp)
        shutil.copy(HERE / 'birzeit-logo.png', tmp)
        r = subprocess.run(['tectonic', '-X', 'compile', '--keep-logs', 'main.tex'], cwd=tmp,
                           capture_output=True, text=True)
        log = (tmp / 'main.log').read_text(errors='ignore') if (tmp / 'main.log').exists() else ''
        missing = sorted(set(re.findall(r'Missing character: There is no (.) ', log)))
        if missing:
            print(f'{slug}: missing glyphs: {" ".join(missing)}')
        if r.returncode != 0:
            (HERE / f'failed-{slug}.tex').write_text(tex)
            sys.exit(f'{slug}: tectonic failed (source saved as scripts/extras-pdf/failed-{slug}.tex)\n{r.stderr[-3000:]}')
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(tmp / 'main.pdf', out)
    print(f'{slug}: {out.relative_to(ROOT)}')


if __name__ == '__main__':
    for s in (sys.argv[1:] or SLUGS):
        build(s)
