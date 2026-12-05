"""Draws figures for the Lab Notes as SVGs, reusing the helpers in draw-figures.py.

  notes/lamp-states.svg   the State Machines note's example: a lamp with three modes,
                          SW1 steps through them, a 10 s time-out, a 250 ms blink tick
  notes/breadboard.svg    the Breadboard Wiring note: which holes are connected inside a breadboard

Run from the repo root:  python3 scripts/draw-notes.py"""
import importlib.util, os

_spec = importlib.util.spec_from_file_location('figs', os.path.join(os.path.dirname(__file__), 'draw-figures.py'))
figs = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(figs)


def lamp_states(path):
    nodes = {'off': (230, 330, 'OFF', 'LED off', *figs.OFF),
             'on': (560, 150, 'ON', 'green', '#16a34a', '#ffffff', '#166534'),
             'blink': (890, 330, 'BLINK', 'blue blinks', '#2563eb', '#ffffff', '#1e40af')}
    edges = [('off', 'on', figs.SW1C, 'SW1: green on, note the time', -50, -40, -10, 'middle', True),
             ('on', 'blink', figs.SW1C, 'SW1: green off', -50, 40, -10, 'middle', True),
             ('blink', 'off', figs.SW1C, 'SW1: blue off', 0, 0, -16, 'middle', True),
             ('on', 'off', figs.TIMC, '10 s passed: green off', -50, 30, 14, 'middle', True)]
    loops = [('blink', 'right', figs.TIMC, 'every 250 ms: toggle blue', 'start')]
    figs.state_diagram(path, 1220, 470, 'State diagram of the lamp. OFF, LED off: SW1 turns green on, notes the time, and goes to ON. ON, green: SW1 turns green off and goes to BLINK; after 10 seconds with no press it turns green off and goes back to OFF. BLINK: blue toggles every 250 ms and the state stays BLINK; SW1 turns blue off and goes to OFF.',
                       nodes, edges, loops, start=('off', 'left'),
                       key=((figs.SW1C, 'SW1 pressed'), (figs.TIMC, 'time passed')))


def breadboard(path):
    W, H = 1060, 650
    s = figs.Svg(W, H, 'Inside a breadboard. Each numbered column of five holes, a to e, is one connected group; f to j below the centre gap is a separate group. The two long rows at the top and bottom are the power rails: every hole along the red + row is connected, and every hole along the blue - row is connected. On some long boards the rails are split in the middle.')
    X0, P, N = 130, 34, 15                      # first column x, hole pitch, columns shown
    xs = [X0 + i * P for i in range(N)]
    rails_top = {'+': 70, '-': 102}
    rows = {r: 168 + i * P for i, r in enumerate('abcde')}
    rows.update({r: 360 + i * P for i, r in enumerate('fghij')})
    rails_bot = {'+': 568, '-': 600}
    RED, BLUE, TEAL, VIOLET = '#d93025', '#2563eb', figs.TEAL, '#7c3aed'
    x_end = xs[-1] + 26
    s.rect(X0 - 50, 40, x_end - X0 + 70, 588, '#f3f1ec', '#c9c4b8', r=10)
    # Rail stripes and labels
    for rails in (rails_top, rails_bot):
        for sign, y in rails.items():
            c = RED if sign == '+' else BLUE
            s.line([(X0 - 30, y - 16 if sign == '+' else y + 16), (x_end, y - 16 if sign == '+' else y + 16)], c, w=2)
            s.text(X0 - 36, y, sign, 18, c, weight='800')
    # Centre gap
    s.rect(X0 - 50, rows['e'] + 22, x_end - X0 + 70, rows['f'] - rows['e'] - 44, '#e2ded4')
    # Highlights (drawn under the holes)
    s.rect(xs[0] - 14, rails_top['+'] - 12, xs[-1] - xs[0] + 28, 24, RED + '33', RED, r=12, sw=2)
    s.rect(xs[0] - 14, rails_top['-'] - 12, xs[-1] - xs[0] + 28, 24, BLUE + '33', BLUE, r=12, sw=2)
    s.rect(xs[3] - 14, rows['a'] - 14, 28, rows['e'] - rows['a'] + 28, TEAL + '33', TEAL, r=12, sw=2)
    s.rect(xs[3] - 14, rows['f'] - 14, 28, rows['j'] - rows['f'] + 28, VIOLET + '33', VIOLET, r=12, sw=2)
    # Holes
    for y in list(rails_top.values()) + list(rails_bot.values()):
        for i, x in enumerate(xs):
            if i % 6 != 5:                      # Rails come in groups of five
                s.rect(x - 5, y - 5, 10, 10, '#4b4f56', r=2)
    for r, y in rows.items():
        s.text(X0 - 30, y, r, 14, figs.DIM, weight='700')
        for x in xs:
            s.rect(x - 5, y - 5, 10, 10, '#4b4f56', r=2)
    for i, x in enumerate(xs):
        if i % 5 == 0 or i == 3:
            s.text(x, rows['a'] - 30, str(i + 1), 12, figs.DIM, weight='700')
            s.text(x, rows['j'] + 30, str(i + 1), 12, figs.DIM, weight='700')
    # Callouts on the right
    lx = x_end + 40
    def callout(y_from, x_from, y, text, sub, color):
        s.line([(x_from, y_from), (lx - 10, y)], color, w=2)
        s.text(lx, y - 9, text, 14, color, anchor='start', weight='700')
        s.text(lx, y + 11, sub, 12.5, figs.INK, anchor='start')
    callout(rails_top['+'], xs[-1] + 14, 66, '+ rail', 'the whole row is connected', RED)
    callout(rails_top['-'], xs[-1] + 14, 120, '- rail', 'a separate whole row', BLUE)
    callout(rows['c'], xs[3] + 14, 220, 'column 4, a to e', '5 holes, connected together', TEAL)
    callout((rows['e'] + rows['f']) / 2, xs[-1] + 26, 300, 'centre gap', 'nothing crosses it', figs.DIM)
    callout(rows['h'], xs[3] + 14, 400, 'column 4, f to j', 'another group, not joined to a to e', VIOLET)
    s.text(lx, 560, 'Long boards: the rails may be', 12.5, figs.DIM, anchor='start')
    s.text(lx, 580, 'split in the middle. Check with', 12.5, figs.DIM, anchor='start')
    s.text(lx, 600, 'a multimeter, or bridge them.', 12.5, figs.DIM, anchor='start')
    s.save(path)


if __name__ == '__main__':
    os.makedirs('public/images/notes', exist_ok=True)
    lamp_states('public/images/notes/lamp-states.svg')
    breadboard('public/images/notes/breadboard.svg')
