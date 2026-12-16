"""Draws figures for the Lab Notes as SVGs, reusing the helpers in draw-figures.py.

  notes/lamp-states.svg   the State Machines note's example: a lamp with three modes,
                          SW1 steps through them, a 10 s time-out, a 250 ms blink tick
  notes/breadboard.svg    the Breadboard Wiring note: which holes are connected inside a breadboard
  notes/split-rails.svg   full-size boards: each power rail is two halves, and the wire that joins them
  notes/led-button.svg    an LED on PD0 and a button on PE0, wired from the LaunchPad headers
                          (header locations: setup/pinout)
  notes/led-close.svg     close-ups for the LED, button and potentiometer sections: each part
  notes/button-close.svg  on a short piece of breadboard, wired from the LaunchPad
  notes/pot-close.svg
  notes/pointer-memory.svg  the Pointers note: x and p as boxes in RAM, p holding x's address
  notes/port-pointers.svg   the Pointers note: GPIOD and GPIOF point at two copies of one register
                            layout, so port->DIR is the same offset (+0x400) from either base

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
    s = figs.Svg(W, H, 'Inside a breadboard. Each numbered column of five holes, a–e, is one connected group; f–j below the centre gap is a separate group. The two long rows at the top and bottom are the power rails: every hole along the red + row is connected, and every hole along the blue - row is connected. On many full-size boards each rail is split in the middle into two halves.')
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
    callout(rails_top['+'], xs[-1] + 14, 66, '+ rail', 'connected along the row', RED)
    callout(rails_top['-'], xs[-1] + 14, 120, '- rail', 'a separate row', BLUE)
    callout(rows['c'], xs[3] + 14, 220, 'column 4, a–e', '5 holes, connected together', TEAL)
    callout((rows['e'] + rows['f']) / 2, xs[-1] + 26, 300, 'centre gap', 'nothing crosses it', figs.DIM)
    callout(rows['h'], xs[3] + 14, 400, 'column 4, f–j', 'another group, not joined to a–e', VIOLET)
    s.text(lx, 560, 'Full-size boards: each rail is', 12.5, figs.DIM, anchor='start')
    s.text(lx, 580, 'often two halves, split in the', 12.5, figs.DIM, anchor='start')
    s.text(lx, 600, 'middle. See the next figure.', 12.5, figs.DIM, anchor='start')
    s.save(path)


def split_rails(path):
    W, H = 1100, 500
    s = figs.Svg(W, H, 'Power rails on a full-size breadboard. Top: as bought, each rail is two halves. The printed red and blue lines stop in the middle, and the left half of the + rail is not connected to the right half; the same for the - rail. Bottom: a short red wire across the break joins the two halves of the + rail, and a short black wire joins the two halves of the - rail, so each rail runs the whole length.')
    RED, BLUE = '#d93025', '#2563eb'
    P, n = 15, 25                               # hole pitch, holes per half (five groups of five)
    x0 = 70
    half = (n + (n // 5 - 1)) * P               # holes plus the space between groups
    gap = 90
    xl0, xr0 = x0, x0 + half + gap

    def hole_xs(start):
        out, x = [], start
        for i in range(n):
            out.append(x)
            x += P * (2 if i % 5 == 4 else 1)
        return out

    def panel(top, title, sub, bridged):
        s.text(x0 - 30, top, title, 15, figs.INK, anchor='start', weight='700')
        s.text(x0 - 30, top + 22, sub, 12.5, figs.DIM, anchor='start')
        yp, ym = top + 75, top + 115
        s.rect(x0 - 40, top + 45, 2 * half + gap + 60, 100, '#f3f1ec', '#c9c4b8', r=10)
        for xs, tint_p, tint_m in ((hole_xs(xl0), RED, BLUE), (hole_xs(xr0), '#f08c00', '#7c3aed')):
            a, b = xs[0] - 10, xs[-1] + 10
            # printed lines, one per half: they stop where the rail stops
            s.line([(a, yp - 18), (b, yp - 18)], RED, w=2)
            s.line([(a, ym + 18), (b, ym + 18)], BLUE, w=2)
            if not bridged:
                s.rect(a, yp - 11, b - a, 22, tint_p + '2e', tint_p, r=11, sw=2)
                s.rect(a, ym - 11, b - a, 22, tint_m + '2e', tint_m, r=11, sw=2)
            for x in xs:
                s.rect(x - 4.5, yp - 4.5, 9, 9, '#4b4f56', r=2)
                s.rect(x - 4.5, ym - 4.5, 9, 9, '#4b4f56', r=2)
        s.text(x0 - 22, yp, '+', 17, RED, weight='800')
        s.text(x0 - 22, ym, '-', 17, BLUE, weight='800')
        mid = xl0 + half + gap / 2 - P / 2
        lx, rx = hole_xs(xl0)[-1], hole_xs(xr0)[0]
        if bridged:
            for y, c in ((yp, figs.WIRE['pwr']), (ym, figs.WIRE['gnd'])):
                s.add(f"<path d='M{lx},{y} C{lx + 15},{y - 34} {rx - 15},{y - 34} {rx},{y}' fill='none' stroke='{c}' stroke-width='4' stroke-linecap='round'/>")
                figs.dot(s, lx, y); figs.dot(s, rx, y)
            s.text(mid, top + 168, 'one short wire per rail, across the break', 13, figs.INK, weight='700')
        else:
            s.text(mid, yp, 'break', 12, figs.DIM, weight='700')
            s.text(mid, ym, 'break', 12, figs.DIM, weight='700')
            s.text((xl0 + lx) / 2, top + 168, 'left half: one connected strip per rail', 13, figs.INK, weight='700')
            s.text((xr0 + hole_xs(xr0)[-1]) / 2, top + 168, 'right half: a different strip, not joined to the left', 13, figs.INK, weight='700')

    panel(30, 'As bought: each rail is two halves', 'The printed red and blue lines stop in the middle. That gap is where the rail is cut.', False)
    panel(290, 'Bridged: each rail runs the whole length', 'Plug one short wire across each break, or keep all your power and ground on one half.', True)
    s.save(path)


def led_button(path):
    W, H = 1200, 620
    s = figs.Svg(W, H, 'An LED on PD0 and a button on PE0. From the LaunchPad: 3.3V (J1.1) to the + rail and GND (J3.2) to the - rail. PD0 (J3.3) goes to column 6; a 330 ohm resistor joins column 6 to column 10; the LED long leg is in column 10 and its short leg in the - rail. The button sits across the centre gap with legs in columns 15 and 17, rows e and f. PE0 (J2.3) goes under the board to column 15, row j, the group of the bottom-left leg; the diagonally opposite leg, column 17 row e, has a black wire up to the - rail.')
    RED, BLUE = '#d93025', '#2563eb'
    X0, P, N = 330, 30, 20
    cx = lambda c: X0 + (c - 1) * P
    yplus, yminus, ch_pd0 = 60, 92, 124
    rows = {r: 175 + i * P for i, r in enumerate('abcde')}
    rows.update({r: 365 + i * P for i, r in enumerate('fghij')})
    x_end = cx(N) + 24
    y_under = rows['j'] + 80                     # under the board's bottom edge
    W_ = figs.WIRE
    # board
    s.rect(X0 - 40, 30, x_end - X0 + 60, rows['j'] + 30, '#f3f1ec', '#c9c4b8', r=10)
    s.rect(X0 - 40, rows['e'] + 22, x_end - X0 + 60, rows['f'] - rows['e'] - 44, '#e2ded4')
    for y, sign, c, dy in ((yplus, '+', RED, -14), (yminus, '-', BLUE, 14)):
        s.line([(X0 - 20, y + dy), (x_end - 4, y + dy)], c, w=2)
        s.text(x_end + 8, y, sign, 17, c, weight='800')
        for i in range(N):
            if i % 6 != 5:
                s.rect(cx(i + 1) - 4.5, y - 4.5, 9, 9, '#4b4f56', r=2)
    for r, y in rows.items():
        s.text(X0 - 24, y, r, 13, figs.DIM, weight='700')
        for c in range(1, N + 1):
            s.rect(cx(c) - 4.5, y - 4.5, 9, 9, '#4b4f56', r=2)
    for c in (1, 5, 6, 10, 15, 17, 20):
        s.text(cx(c), rows['j'] + 25, str(c), 11.5, figs.DIM, weight='700')

    # LaunchPad header pins
    s.rect(40, 50, 210, 190, '#f4d6d6', '#c99a9a', r=10)
    s.text(145, 72, 'LaunchPad', 15, figs.INK, weight='700')
    for name, where, y in (('3.3V', 'J1.1', 105), ('GND', 'J3.2', 140), ('PD0', 'J3.3', 175), ('PE0', 'J2.3', 210)):
        s.text(70, y, name, 13, figs.INK, anchor='start', weight='700', mono=True)
        s.text(150, y, where, 12, figs.DIM, anchor='start', mono=True)
        s.rect(244, y - 6, 12, 12, '#d9a400', r=2)
    s.line([(256, 105), (266, 105), (266, yplus), (cx(1), yplus)], W_['pwr']); figs.dot(s, cx(1), yplus)
    s.line([(256, 140), (276, 140), (276, yminus), (cx(2), yminus)], W_['gnd']); figs.dot(s, cx(2), yminus)
    s.line([(256, 175), (286, 175), (286, ch_pd0), (cx(6), ch_pd0), (cx(6), rows['a'])], W_['data']); figs.dot(s, cx(6), rows['a'])
    # up between columns 15 and 16, so the column numbers stay clear, then into column 15
    xg, yg = cx(15) + P / 2, rows['j'] + 12
    s.line([(256, 210), (270, 210), (270, y_under), (xg, y_under), (xg, yg), (cx(15), yg), (cx(15), rows['j'])], W_['ctl']); figs.dot(s, cx(15), rows['j'])

    # resistor, column 6 to column 10 in row c
    y = rows['c']
    s.line([(cx(6), y), (cx(10), y)], '#8a8f98', w=2.5)
    bx = (cx(6) + cx(10)) / 2
    s.rect(bx - 30, y - 10, 60, 20, '#e8c99a', '#a07a44', r=8)
    for i, band in enumerate(('#f08c00', '#f08c00', '#7a4a1e')):
        s.rect(bx - 18 + i * 10, y - 10, 5, 20, band)
    figs.dot(s, cx(6), y); figs.dot(s, cx(10), y)
    s.rect(bx - 26, y + 15, 52, 20, '#ffffff', r=4)
    s.text(bx, y + 25, '330 Ω', 12.5, figs.INK, weight='700')

    # LED: long leg in column 10 row b, short leg in the - rail at column 11
    ledx, ledy = (cx(10) + cx(11)) / 2, 138
    s.line([(cx(10), rows['b']), (cx(10), ledy + 4)], '#8a8f98', w=2.5)
    s.line([(cx(11), ledy - 4), (cx(11), yminus)], '#8a8f98', w=2.5)
    s.add(f"<circle cx='{ledx}' cy='{ledy}' r='14' fill='#ff6b6b' stroke='#b42318' stroke-width='2'/>")
    figs.dot(s, cx(10), rows['b']); figs.dot(s, cx(11), yminus)

    # button across the gap: legs in columns 15 and 17, rows e and f
    bl, br, bt, bb = cx(15), cx(17), rows['e'], rows['f']
    s.rect(bl - 8, bt - 8, br - bl + 16, bb - bt + 16, '#3a3f47', '#1f2328', r=6)
    s.add(f"<circle cx='{(bl + br) / 2}' cy='{(bt + bb) / 2}' r='17' fill='#6b7280' stroke='#1f2328' stroke-width='2'/>")
    for x, yy in ((bl, bt), (br, bt), (bl, bb), (br, bb)):
        s.rect(x - 4.5, yy - 4.5, 9, 9, '#c9ccd1', r=2)
    for x, yy in ((bl, bb), (br, bt)):
        s.add(f"<circle cx='{x}' cy='{yy}' r='10' fill='none' stroke='{figs.TEAL}' stroke-width='3'/>")
    # its ground: column 17, row a, straight up to the - rail
    s.line([(br, rows['a']), (br, yminus)], W_['gnd'])
    figs.dot(s, br, rows['a']); figs.dot(s, br, yminus)

    # callouts
    lx = x_end + 40
    def note(y, head, *lines, color=figs.INK):
        s.text(lx, y, head, 14, color, anchor='start', weight='700')
        for i, t in enumerate(lines):
            s.text(lx, y + 20 * (i + 1), t, 12.5, figs.INK, anchor='start')
    note(70, 'Rails', '3.3V on +, GND on -', color=RED)
    note(150, 'LED', 'long leg (+) in column 10,', 'short leg (-) in the - rail')
    note(250, 'Resistor', 'column 6 (PD0) to', 'column 10 (the LED)')
    note(360, 'Button', 'across the centre gap;', 'use two diagonal legs', '(ringed): PE0 to one,', 'GND to the other', color=figs.TEAL)
    s.text(W / 2, H - 20, 'Colour code: red for power, black for ground, any other colour for a signal.', 12.5, figs.DIM)
    s.save(path)

# ------------------------------------------------------------------ close-ups, one part each
RED_, BLUE_ = '#d93025', '#2563eb'

class Close:
    """A short piece of breadboard (rails, a–e, and f–j if bottom) with a LaunchPad pin block."""
    X0, P = 330, 34

    def __init__(self, W, H, label, ncols, pins, bottom):
        self.s = s = figs.Svg(W, H, label)
        self.yplus, self.yminus = 60, 94
        self.rows = {r: 190 + i * self.P for i, r in enumerate('abcde')}
        if bottom:
            self.rows.update({r: self.rows['e'] + 2 * self.P + i * self.P for i, r in enumerate('fghij')})
        last = self.rows['j' if bottom else 'e']
        self.x_end = self.cx(ncols) + 24
        s.rect(self.X0 - 40, 30, self.x_end - self.X0 + 60, last + 52 - 30, '#f3f1ec', '#c9c4b8', r=10)
        if bottom:
            s.rect(self.X0 - 40, self.rows['e'] + 22, self.x_end - self.X0 + 60, self.rows['f'] - self.rows['e'] - 44, '#e2ded4')
        for y, sign, c, dy in ((self.yplus, '+', RED_, -15), (self.yminus, '-', BLUE_, 15)):
            s.line([(self.X0 - 20, y + dy), (self.x_end - 4, y + dy)], c, w=2)
            s.text(self.x_end + 8, y, sign, 17, c, weight='800')
            for i in range(ncols):
                if i % 6 != 5:
                    self.hole(self.cx(i + 1), y)
        for r, y in self.rows.items():
            s.text(self.X0 - 24, y, r, 13, figs.DIM, weight='700')
            for c in range(1, ncols + 1):
                self.hole(self.cx(c), y)
        for c in range(1, ncols + 1):
            s.text(self.cx(c), last + 28, str(c), 11.5, figs.DIM, weight='700')
        self.last = last
        # LaunchPad pins
        top = 50
        s.rect(40, top, 210, 60 + 36 * len(pins), '#f4d6d6', '#c99a9a', r=10)
        s.text(145, top + 22, 'LaunchPad', 15, figs.INK, weight='700')
        self.pin_y = {}
        for i, (name, where) in enumerate(pins):
            y = top + 58 + 36 * i
            s.text(64, y, name, 13, figs.INK, anchor='start', weight='700', mono=True)
            s.text(166, y, where, 12, figs.DIM, anchor='start', mono=True)
            s.rect(244, y - 6, 12, 12, '#d9a400', r=2)
            self.pin_y[name] = y

    def cx(self, c):
        return self.X0 + (c - 1) * self.P

    def hole(self, x, y):
        self.s.rect(x - 5, y - 5, 10, 10, '#4b4f56', r=2)

    def wire(self, pts, kind):
        self.s.line(pts, figs.WIRE[kind], w=4)
        figs.dot(self.s, *pts[-1])

    def to_rail(self, name, x_turn, sign, col, kind):
        y = self.yplus if sign == '+' else self.yminus
        self.wire([(256, self.pin_y[name]), (x_turn, self.pin_y[name]), (x_turn, y), (self.cx(col), y)], kind)

    def jumper(self, col, row_y, rail_y, kind):
        self.wire([(self.cx(col), row_y), (self.cx(col), rail_y)], kind)
        figs.dot(self.s, self.cx(col), row_y)

    def notes(self, x, items):
        s, y = self.s, items[0][0]
        for y, head, color, lines in items:
            s.text(x, y, head, 14, color, anchor='start', weight='700')
            for i, t in enumerate(lines):
                s.text(x, y + 20 * (i + 1), t, 12.5, figs.INK, anchor='start')


def led_close(path):
    b = Close(1000, 400, 'Close-up of an LED on a breadboard. PD0 (J3.3) goes to column 3. A 330 ohm resistor goes from column 3 to column 7. The LED has its long leg (+) in column 7 and its short leg (-), on the flat side of the rim, in the - rail. GND (J3.2) goes to the - rail.',
              12, [('GND', 'J3.2'), ('PD0', 'J3.3')], bottom=False)
    s, cx, R = b.s, b.cx, b.rows
    b.to_rail('GND', 272, '-', 1, 'gnd')
    b.wire([(256, b.pin_y['PD0']), (286, b.pin_y['PD0']), (286, 140), (cx(3), 140), (cx(3), R['a'])], 'data')
    # resistor in row c, column 3 to column 7
    y = R['c']
    s.line([(cx(3), y), (cx(7), y)], '#8a8f98', w=3)
    mx = (cx(3) + cx(7)) / 2
    s.rect(mx - 34, y - 11, 68, 22, '#e8c99a', '#a07a44', r=9)
    for i, band in enumerate(('#f08c00', '#f08c00', '#7a4a1e')):
        s.rect(mx - 20 + i * 11, y - 11, 5, 22, band)
    figs.dot(s, cx(3), y); figs.dot(s, cx(7), y)
    s.rect(mx - 28, y + 15, 56, 20, '#ffffff', r=4)
    s.text(mx, y + 25, '330 Ω', 12.5, figs.INK, weight='700')
    # LED: long leg into column 7 row b, short leg into the - rail at column 8
    lx, ly, r = (cx(7) + cx(8)) / 2, 148, 19
    s.line([(cx(7), R['b']), (cx(7), ly + 6)], '#8a8f98', w=3)
    s.line([(cx(8), ly - 6), (cx(8), b.yminus)], '#8a8f98', w=3)
    dx = 13                                   # the flat side, on the cathode (right)
    dy = (r * r - dx * dx) ** 0.5
    s.add(f"<path d='M{lx + dx},{ly - dy:.1f} A{r},{r} 0 1,0 {lx + dx},{ly + dy:.1f} Z' fill='#ff6b6b' stroke='#b42318' stroke-width='2.5'/>")
    figs.dot(s, cx(7), R['b']); figs.dot(s, cx(8), b.yminus)
    s.text(cx(7) - 10, 178, '+', 15, '#b42318', anchor='end', weight='800')
    b.notes(b.x_end + 40, [(70, 'LED', '#b42318', ['long leg (+) in column 7,', 'with the resistor', 'short leg (-) on the flat', 'side, in the - rail']),
                           (200, 'Resistor', figs.INK, ['330 Ω, column 3 (PD0)', 'to column 7'])])
    s.save(path)


def button_close(path):
    b = Close(1000, 630, 'Close-up of a push button on a breadboard, across the centre gap, legs in columns 5 and 7, rows e and f. Inside the button, the two left legs are joined across the gap, and so are the two right legs; pressing joins the left pair to the right pair. PE0 (J2.3) goes under the board to column 5, row h, the group of the bottom-left leg. A black wire goes from column 7, row a, the group of the top-right leg, to the - rail. GND (J3.2) goes to the - rail.',
              12, [('GND', 'J3.2'), ('PE0', 'J2.3')], bottom=True)
    s, cx, R = b.s, b.cx, b.rows
    b.to_rail('GND', 272, '-', 1, 'gnd')
    y_under = b.last + 62
    # up between columns 5 and 6, so the column numbers stay clear, then into column 5
    xg, yg = cx(5) + b.P / 2, (R['i'] + R['j']) / 2
    b.wire([(256, b.pin_y['PE0']), (286, b.pin_y['PE0']), (286, y_under), (xg, y_under), (xg, yg), (cx(5), yg), (cx(5), R['h'])], 'ctl')
    b.jumper(7, R['a'], b.yminus, 'gnd')
    l, r_, t, bt = cx(5), cx(7), R['e'], R['f']
    s.rect(l - 10, t - 10, r_ - l + 20, bt - t + 20, '#3a3f47', '#1f2328', r=7)
    s.add(f"<circle cx='{(l + r_) / 2}' cy='{(t + bt) / 2}' r='20' fill='#6b7280' stroke='#1f2328' stroke-width='2'/>")
    for x in (l, r_):                                         # joined inside, always: across the gap
        s.line([(x, t + 7), (x, bt - 7)], '#f0c419', w=2.5, dash='5 4')
    for x, y in ((l, t), (r_, t), (l, bt), (r_, bt)):
        s.rect(x - 5, y - 5, 10, 10, '#c9ccd1', r=2)
    for x, y in ((l, bt), (r_, t)):
        s.add(f"<circle cx='{x}' cy='{y}' r='11' fill='none' stroke='{figs.TEAL}' stroke-width='3'/>")
    b.notes(b.x_end + 40, [(70, 'Across the gap', figs.INK, ['each leg gets its own', 'group of five']),
                           (170, 'Joined inside', '#b8860b', ['the two left legs, and the', 'two right legs (dashed),', 'across the gap: pressing', 'joins left to right']),
                           (310, 'Diagonal legs', figs.TEAL, ['(ringed) are always on', 'different contacts: PE0', 'to one, GND to the other'])])
    s.save(path)


def pot_close(path):
    b = Close(1000, 400, 'Close-up of a potentiometer on a breadboard, its three legs in columns 5, 6 and 7 of row e. 3.3V (J1.1) goes to the + rail and GND (J3.2) to the - rail. A red wire joins column 5 to the + rail and a black wire joins column 7 to the - rail. The middle leg, the wiper in column 6, goes to PE3 (AIN0, J3.9).',
              12, [('3.3V', 'J1.1'), ('GND', 'J3.2'), ('PE3', 'J3.9')], bottom=False)
    s, cx, R = b.s, b.cx, b.rows
    b.to_rail('3.3V', 266, '+', 1, 'pwr')
    b.to_rail('GND', 278, '-', 2, 'gnd')
    b.jumper(5, R['a'], b.yplus, 'pwr')
    b.jumper(7, R['a'], b.yminus, 'gnd')
    mid = (R['a'] + R['b']) / 2
    b.wire([(256, b.pin_y['PE3']), (290, b.pin_y['PE3']), (290, mid), (cx(6), mid), (cx(6), R['b'])], 'pot')
    # the potentiometer: body over rows c and d, legs in row e
    l, r_ = cx(5), cx(7)
    s.rect(l - 22, R['c'] - 22, r_ - l + 44, R['e'] - R['c'] + 8, '#2b5fb8', '#1e4a94', r=8)
    kx, ky = cx(6), (R['c'] + R['d']) / 2
    s.add(f"<circle cx='{kx}' cy='{ky}' r='19' fill='#e8eef8' stroke='#1e4a94' stroke-width='2'/>")
    s.line([(kx, ky - 15), (kx, ky + 2)], '#2b5fb8', w=4)
    for c in (5, 6, 7):
        s.rect(cx(c) - 5, R['e'] - 5, 10, 10, '#c9ccd1', r=2)
    b.notes(b.x_end + 40, [(70, 'Outer legs', figs.INK, ['3.3V and GND, through', 'the rails (swap them and', 'the knob turns the other way)']),
                           (190, 'Middle leg (wiper)', '#2563eb', ['to PE3 (AIN0): 0–3.3 V', 'as you turn the knob'])])
    s.save(path)


def pointer_memory(path):
    W, H = 820, 330
    s = figs.Svg(W, H, 'Memory as numbered boxes. At address 0x2000.0004 is x, holding 10. At address 0x2000.0008 is p, holding 0x2000.0004, the address of x; an arrow goes from p to x. uint32_t x = 10; uint32_t *p = &x; then *p is the box p points at, so *p = 25 changes x to 25.')
    X, BW, BH, Y0 = 200, 260, 56, 40
    rows = [('0x2000.0000', '', '', False), ('0x2000.0004', 'x', '10', True),
            ('0x2000.0008', 'p', '0x2000.0004', True), ('0x2000.000C', '', '', False)]
    s.text(X + BW / 2, 18, 'RAM', 13, figs.DIM, weight='700')
    for i, (addr, name, val, used) in enumerate(rows):
        y = Y0 + i * BH
        s.rect(X, y, BW, BH, '#ffffff' if used else '#f4f5f7', figs.INK, sw=1.5)
        s.text(X - 14, y + BH / 2, addr, 13, figs.DIM, anchor='end', mono=True)
        if used:
            s.text(X + BW / 2, y + BH / 2, val, 17, figs.TEAL if name == 'p' else figs.INK, weight='700', mono=True)
            s.text(X + 18, y + BH / 2, name, 17, figs.INK, anchor='start', weight='700', mono=True)
    # arrow from p's box round the left side up to x's box
    yp, yx = Y0 + 2 * BH + BH / 2, Y0 + BH + BH / 2
    s.line([(X + BW + 4, yp), (X + BW + 44, yp), (X + BW + 44, yx), (X + BW + 8, yx)], figs.TEAL, w=3, marker_end=True)
    s.text(X + BW + 58, (yp + yx) / 2, 'p points to x', 13, figs.TEAL, anchor='start', weight='700')
    s.text(X - 120, 300, 'uint32_t x = 10;  uint32_t *p = &x;  *p = 25;  // x is now 25', 14, figs.INK, anchor='start', mono=True)
    s.save(path)


def port_pointers(path):
    W, H = 1000, 380
    s = figs.Svg(W, H, 'GPIOD and GPIOF are pointers. GPIOD holds 0x4000.7000 and GPIOF holds 0x4002.5000, the base of each port. Both ports have the same register layout: DATA at +0x3FC, DIR at +0x400, PUR at +0x510 and DEN at +0x51C. So port->DIR is the register 0x400 past whichever base the pointer holds: 0x4000.7400 for GPIOD and 0x4002.5400 for GPIOF. One function that takes a port pointer can set up any port.')
    regs = [('DATA', 0x3FC), ('DIR', 0x400), ('PUR', 0x510), ('DEN', 0x51C)]
    ports = [('GPIOD', 0x40007000, 300), ('GPIOF', 0x40025000, 690)]
    BW, BH, Y0 = 250, 46, 120
    s.text(165, Y0 - 24, 'offset', 13, figs.DIM, weight='700')
    for i, (name, off) in enumerate(regs):
        y = Y0 + i * BH
        s.text(165, y + BH / 2, f'+0x{off:03X}', 14, figs.DIM, mono=True)
    for pname, base, X in ports:
        hx = lambda v: f'0x{v >> 16:04X}.{v & 0xFFFF:04X}'
        # the pointer itself
        s.rect(X + 10, 20, BW - 20, 40, '#ffffff', figs.TEAL, r=6, sw=2)
        s.text(X + BW / 2, 40, f'{pname} = {hx(base)}', 14, figs.TEAL, weight='700', mono=True)
        s.line([(X + BW / 2, 60), (X + BW / 2, Y0 - 8)], figs.TEAL, w=3, marker_end=True)
        s.rect(X, Y0 - 4, BW, 4, figs.INK)
        for i, (name, off) in enumerate(regs):
            y = Y0 + i * BH
            act = name == 'DIR'
            s.rect(X, y, BW, BH, '#e6f4f5' if act else '#ffffff', figs.INK, sw=1.5)
            s.text(X + 16, y + BH / 2, name, 15, figs.INK, anchor='start', weight='700', mono=True)
            s.text(X + BW - 14, y + BH / 2, hx(base + off), 13, figs.DIM, anchor='end', mono=True)
    s.text(W / 2, Y0 + 4 * BH + 40, 'port->DIR  =  the register 0x400 past the base in port', 15, figs.INK, weight='700', mono=True)
    s.save(path)


if __name__ == '__main__':
    os.makedirs('public/images/notes', exist_ok=True)
    lamp_states('public/images/notes/lamp-states.svg')
    breadboard('public/images/notes/breadboard.svg')
    split_rails('public/images/notes/split-rails.svg')
    led_button('public/images/notes/led-button.svg')
    led_close('public/images/notes/led-close.svg')
    button_close('public/images/notes/button-close.svg')
    pot_close('public/images/notes/pot-close.svg')
    pointer_memory('public/images/notes/pointer-memory.svg')
    port_pointers('public/images/notes/port-pointers.svg')
