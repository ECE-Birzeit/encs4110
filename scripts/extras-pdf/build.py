#!/usr/bin/env python3
"""Theory PDFs for the Extra Experiments, in the lab manual's style.

    python3 scripts/extras-pdf/build.py          # all three
    python3 scripts/extras-pdf/build.py pwm      # one

Reads extras/theory/<slug>.md (the full Background, kept out of the site) and writes
public/extras/encs4110_<slug>.pdf, which the experiment's summary box links to.

Needs pandoc, tectonic, and rsvg-convert (brew install pandoc tectonic librsvg).
preamble.tex is a copy of the lab manual's, so the PDFs look like its chapters; the
manual itself isn't touched.
"""
import re, shutil, subprocess, sys, tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SLUGS = ['pwm', 'i2c-lcd', 'qei']
LABEL = {'pwm': 'Extra Experiment A', 'i2c-lcd': 'Extra Experiment B', 'qei': 'Extra Experiment C'}

TEMPLATE = r"""\documentclass[11pt,a4paper,oneside]{scrreprt}
\input{preamble}
\usepackage{longtable}
\providecommand{\pandocbounded}[1]{#1}
\newcounter{none}  % pandoc's uncaptioned tables set \LTcaptype{none}
\renewcommand\thesection{\arabic{section}}
\renewcommand\thesubsection{\thesection.\arabic{subsection}}
\renewcommand\thesubsubsection{\thesubsection.\arabic{subsubsection}}
\setlength{\parindent}{0pt}
\setlength{\parskip}{0.5em}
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
    {\Large\bfseries <<LABEL>>\par}
    \vspace{0.8cm}
    {\Huge\bfseries <<TITLE>>\par}
    \vspace{0.6cm}
    {\large Theoretical Background\par}
    \vfill
  \end{center}
  \begin{flushleft}
    {\large \textbf{Date:} \MonthYear}
  \end{flushleft}
\end{titlepage}
\tableofcontents
\newpage
<<BODY>>
\end{document}
"""


def prepare(md: str, tmp: Path) -> tuple[str, str]:
    title = re.match(r'# (.+)\n', md).group(1)
    md = md[md.index('\n') + 1:]
    # ::: type Title ... :::  ->  a bold title, then the content
    md = re.sub(r'^:::+ *\w+ *(.*)$', lambda m: f'**{m.group(1)}**\n' if m.group(1) else '', md, flags=re.M)
    md = re.sub(r'^:::+ *$', '', md, flags=re.M)
    # SVG figures -> PDF, which LaTeX can include
    def figure(m):
        alt, src = m.group(1), m.group(2)
        svg = ROOT / 'public' / src.lstrip('/')
        pdf = tmp / (svg.stem + '.pdf')
        subprocess.run(['rsvg-convert', '-f', 'pdf', '-o', str(pdf), str(svg)], check=True)
        return f'![]({pdf.name}){{width=85%}}'
    md = re.sub(r'!\[([^\]]*)\]\((/[^)]+\.svg)\)', figure, md)
    # Links inside the site mean nothing in a PDF: keep the words
    md = re.sub(r'\[([^\]]+)\]\((?:#|/)[^)]*\)', r'\1', md)
    # Characters Latin Modern doesn't have
    md = md.replace('\u2212', '-').replace('k\u03a9', ' k$\\Omega$').replace('\u03a9', '$\\Omega$')
    # Headings: ### -> section, #### -> subsection, ##### -> subsubsection
    md = re.sub(r'^###(#*) ', lambda m: '#' * (1 + len(m.group(1))) + ' ', md, flags=re.M)
    return title, md


def build(slug: str):
    src = ROOT / 'extras' / 'theory' / f'{slug}.md'
    out = ROOT / 'public' / 'extras' / f'encs4110_{slug}.pdf'
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        title, md = prepare(src.read_text(), tmp)
        body = subprocess.run(
            ['pandoc', '--from', 'markdown+tex_math_dollars+pipe_tables-implicit_figures',
             '--to', 'latex', '--no-highlight', '--wrap=preserve'],
            input=md, capture_output=True, text=True, check=True).stdout
        tex = TEMPLATE.replace('<<LABEL>>', LABEL[slug]).replace('<<TITLE>>', title).replace('<<BODY>>', body)
        (tmp / 'main.tex').write_text(tex)
        shutil.copy(HERE / 'preamble.tex', tmp)
        shutil.copy(HERE / 'birzeit-logo.png', tmp)
        r = subprocess.run(['tectonic', '-X', 'compile', '--keep-logs', 'main.tex'], cwd=tmp,
                           capture_output=True, text=True)
        missing = sorted(set(re.findall(r'Missing character: There is no (.) ', (tmp / 'main.log').read_text(errors='ignore')))) if (tmp / 'main.log').exists() else []
        if missing:
            print(f'{slug}: missing glyphs: {" ".join(missing)}')
        if r.returncode != 0:
            sys.exit(f'{slug}: tectonic failed\n{r.stderr[-3000:]}')
        out.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(tmp / 'main.pdf', out)
    print(f'{slug}: {out.relative_to(ROOT)}')


if __name__ == '__main__':
    for s in (sys.argv[1:] or SLUGS):
        build(s)
