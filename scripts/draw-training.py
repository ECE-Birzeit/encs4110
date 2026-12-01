"""Figures for the Training Assignments (training/*.md), as SVGs in public/images/training/.

  four-leds.svg       four LEDs on PD0-PD3 through 330-ohm resistors to GND (or PC4-PC7)
  counter.svg         the 4-bit count on the LEDs: SW1 up, SW2 down, wrapping
  traffic-light.svg   the phases on a time line, with and without the pedestrian button
  colour-picker.svg   the knob's range split into eight colours
  dice.svg            a roll: colours slowing down, then the result in binary
  level-meter.svg     ADC level to bar graph and RGB colour, with the peak LED
  scanner.svg         the scanner's frames, and speed against the knob
  memory.svg          the third button on PE0, the button colours, and growing rounds
  command-line.svg    commands from PuTTY and the board's answers
  stopwatch.svg       the LCD and what each button does

Run from the repo root:  python3 scripts/draw-training.py
Header pins from scripts/draw-pinout.py (TI SPMU296): PD0-PD3 = J3.3-J3.6, PC4-PC7 = J4.4-J4.7,
PE0 = J2.3, PE3 = J3.9, PE2 = J3.8, GND = J3.2 and J2.1, 3.3V = J1.1."""
import importlib.util, math, os
from html import escape

_spec = importlib.util.spec_from_file_location('figs', os.path.join(os.path.dirname(__file__), 'draw-figures.py'))
figs = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(figs)
Svg, INK, DIM, WIRE, trimmer, state_diagram = figs.Svg, figs.INK, figs.DIM, figs.WIRE, figs.trimmer, figs.state_diagram

OUT = 'public/images/training'
LED = {'red': '#e5484d', 'green': '#30a46c', 'blue': '#3e63dd', 'yellow': '#f5d90a', 'cyan': '#05a2c2',
       'magenta': '#d6409f', 'white': '#ffffff', 'off': '#d0d7de'}
DARK = '#2d333b'
SW1C, SW2C, TIMC, ADCC = '#c2410c', '#7c3aed', '#0f766e', '#2563eb'


def led(s, x, y, color, r=13, label=None):
    """A round LED seen from above: lit with its colour and a glow, or grey when off."""
    if color != 'off':
        s.add(f"<circle cx='{x}' cy='{y}' r='{r + 6}' fill='{LED[color]}' opacity='0.25'/>")
    stroke = '#8c959f' if color in ('off', 'white', 'yellow') else LED[color]
    s.add(f"<circle cx='{x}' cy='{y}' r='{r}' fill='{LED[color]}' stroke='{stroke}' stroke-width='2'/>")
    if label:
        s.text(x, y + r + 14, label, 11, DIM, mono=True)


def strip(s, x, y, bits, color='green', gap=34, labels=None, r=12):
    """Four LEDs left to right, bit 3 first: '0101' lights bits 2 and 0."""
    for i, b in enumerate(bits):
        led(s, x + i * gap, y, color if b == '1' else 'off', r, labels[i] if labels else None)


def arrow(s, x1, y1, x2, y2, color, w=2.5):
    s.add(f"<line x1='{x1}' y1='{y1}' x2='{x2}' y2='{y2}' stroke='{color}' stroke-width='{w}' marker-end='url(#a)'/>")


def tag(s, x, y, text, color, size=12.5, anchor='middle'):
    s.text(x, y, text, size, color, anchor=anchor, weight='700')


def launchpad(s, x0, y0, x1, y1, pins):
    """The LaunchPad as a box with header pins down its left edge: pins = [(y, name, header)]."""
    s.rect(x0, y0, x1 - x0, y1 - y0, '#f4d6d6', '#c99a9a', r=12)
    s.text((x0 + x1) / 2, y0 + 26, 'LaunchPad', 15, INK, weight='700')
    for y, name, where in pins:
        s.rect(x0 - 6, y - 6, 12, 12, '#d9a400', r=2)
        s.text(x0 + 22, y - 8, name, 13, INK, anchor='start', weight='700', mono=True)
        s.text(x0 + 22, y + 10, where, 11.5, DIM, anchor='start', mono=True)


def resistor(s, x, y, label='330 Ω'):
    s.rect(x - 22, y - 8, 44, 16, '#e9d8b4', '#8a6d3b', r=3, sw=1.2)
    for dx in (-10, -2, 6):
        s.rect(x + dx, y - 8, 3, 16, '#8a6d3b')
    s.text(x, y - 18, label, 11, DIM)


def diode(s, x, y, color):
    """An LED symbol pointing left (anode right, cathode left), filled with its colour."""
    fill = LED[color]
    s.add(f"<polygon points='{x + 12},{y - 12} {x + 12},{y + 12} {x - 10},{y}' fill='{fill}' stroke='#1f2328' stroke-width='1.5'/>")
    s.add(f"<line x1='{x - 11}' y1='{y - 12}' x2='{x - 11}' y2='{y + 12}' stroke='#1f2328' stroke-width='2.5'/>")
    for k in (0, 9):
        s.add(f"<line x1='{x - 2 + k}' y1='{y - 16}' x2='{x + 6 + k}' y2='{y - 26}' stroke='#1f2328' stroke-width='1.4' marker-end='url(#a)'/>")


def save(s, name):
    s.save(os.path.join(OUT, name))


# ---------------------------------------------------------------- the four external LEDs
def four_leds(name='four-leds.svg', colors=('green',) * 4, labels=None, title='Four LEDs on PD0 to PD3'):
    s = Svg(820, 470, f'{title}: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. '
                      'PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.')
    pins = [(110 + i * 66, f'PD{i}', f'J3.{3 + i}') for i in range(4)] + [(390, 'GND', 'J3.2')]
    launchpad(s, 560, 60, 790, 430, pins)
    rail = 90
    for i, (y, pname, _) in enumerate(pins[:4]):
        c = WIRE['data']
        s.line([(554, y), (420, y)], c)
        resistor(s, 395, y)
        s.line([(373, y), (262, y)], c)
        diode(s, 250, y, colors[i])
        s.line([(239, y), (rail, y)], WIRE['gnd'])
        figs.dot(s, rail, y)
        lab = labels[i] if labels else f'bit {i}'
        s.text(160, y - 12, lab, 11.5, DIM)
    s.line([(rail, pins[0][0]), (rail, 390), (554, 390)], WIRE['gnd'])
    s.text(rail - 14, 250, 'GND', 12, INK, anchor='end', weight='700')
    s.text(405, 452, 'A 1 on the pin lights its LED. PC4 to PC7 (J4.4 to J4.7) work the same way.', 12.5, DIM)
    save(s, name)


# ---------------------------------------------------------------- binary counter
def counter():
    s = Svg(1000, 300, 'The count on the four LEDs, bit 3 on the left: 0x0 is all off, 0x1 lights bit 0, 0x2 bit 1, 0x3 bits 1 and 0, '
                       'up to 0xF with all four lit, then back to 0x0. SW1 moves one step right, SW2 one step left.')
    seq = ['0000', '0001', '0010', '0011', None, '1110', '1111', '0000']
    names = ['0x0', '0x1', '0x2', '0x3', '', '0xE', '0xF', '0x0']
    x = 40
    xs = []
    for bits, n in zip(seq, names):
        if bits is None:
            s.text(x + 30, 150, '...', 22, DIM, weight='700')
            xs.append(x + 30); x += 70; continue
        s.rect(x - 4, 118, 112, 64, '#f6f8fa', '#d0d7de', r=10)
        strip(s, x + 13, 150, bits, gap=26, r=9)
        s.text(x + 52, 200, n, 14, INK, weight='700', mono=True)
        xs.append(x + 52); x += 126
    for i in range(len(xs) - 1):
        a, b = xs[i], xs[i + 1]
        arrow(s, a + 20, 96, b - 20, 96, SW1C)
        arrow(s, b - 20, 226, a + 20, 226, SW2C)
    tag(s, 500, 66, 'SW1: count up', SW1C)
    tag(s, 500, 256, 'SW2: count down', SW2C)
    s.text(40, 30, 'bit 3 2 1 0', 12, DIM, anchor='start', mono=True)
    s.text(960, 30, '0xF + 1 wraps to 0x0, and 0x0 - 1 to 0xF', 12.5, DIM, anchor='end')
    save(s, 'counter.svg')


# ---------------------------------------------------------------- traffic light
def traffic():
    s = Svg(1000, 330, 'Two time lines of the traffic light. Normal: green 6 s, yellow 2 s, red 6 s, and the walk LED on during red, '
                       'blinking for its last 2 s. With SW1 pressed 2 s into green: green ends 1 s later, then yellow and red as usual.')
    x0, unit = 150, 50
    def row(y, phases, label):
        s.text(x0 - 16, y + 14, label, 13, INK, anchor='end', weight='700')
        t = 0
        for color, dur, text in phases:
            s.rect(x0 + t * unit, y, dur * unit - 2, 28, LED[color], '#57606a' if color == 'yellow' else None, r=4, sw=1)
            s.text(x0 + (t + dur / 2) * unit, y + 14, text, 12, INK if color == 'yellow' else '#fff', weight='700')
            t += dur
    def walk(y, start):
        s.text(x0 - 16, y + 10, 'walk', 12, DIM, anchor='end')
        s.rect(x0 + start * unit, y, 4 * unit - 2, 20, LED['white'], '#57606a', r=4, sw=1)
        for k in range(4):
            s.rect(x0 + (start + 4 + k * 0.5) * unit, y, 0.25 * unit, 20, LED['white'], '#57606a', r=2, sw=1)
        s.text(x0 + (start + 2) * unit, y + 10, 'walk on', 11, INK)
        s.text(x0 + (start + 5) * unit, y + 34, 'blinks: hurry', 11, DIM)
    row(60, [('green', 6, 'green 6 s'), ('yellow', 2, 'yellow 2 s'), ('red', 6, 'red 6 s'), ('green', 2, '')], 'normal')
    walk(94, 8)
    row(190, [('green', 3, 'green'), ('yellow', 2, 'yellow 2 s'), ('red', 6, 'red 6 s'), ('green', 5, '')], 'SW1 pressed')
    walk(224, 5)
    px = x0 + 2 * unit
    arrow(s, px, 160, px, 186, SW1C)
    tag(s, px, 150, 'SW1 at 2 s: 1 s more green', SW1C)
    for t in range(0, 17, 2):
        s.add(f"<line x1='{x0 + t * unit}' y1='290' x2='{x0 + t * unit}' y2='296' stroke='#8c959f' stroke-width='1.5'/>")
        s.text(x0 + t * unit, 308, f'{t} s', 11, DIM)
    s.add(f"<line x1='{x0}' y1='290' x2='{x0 + 16 * unit}' y2='290' stroke='#8c959f' stroke-width='1.5'/>")
    save(s, 'traffic-light.svg')


# ---------------------------------------------------------------- ADC colour picker
def colour_picker():
    s = Svg(1000, 300, 'The potentiometer reading, 0 to 4095, split into eight equal ranges of 512: off, red, yellow, green, cyan, blue, '
                       'magenta, white. Turning the knob up moves the RGB LED through the colours in that order.')
    order = [('off', 'off'), ('red', 'red'), ('yellow', 'yellow'), ('green', 'green'),
             ('cyan', 'cyan'), ('blue', 'blue'), ('magenta', 'magenta'), ('white', 'white')]
    x0, w = 90, 102
    trimmer(s, 45, 70, [], label='')
    s.text(45, 150, 'knob', 12, DIM)
    for i, (c, name) in enumerate(order):
        x = x0 + 30 + i * w
        s.rect(x, 90, w - 4, 50, DARK if c == 'off' else LED[c], '#57606a' if c in ('white', 'yellow') else None, r=6, sw=1)
        led(s, x + w / 2 - 2, 190, c, 14)
        s.text(x + w / 2 - 2, 222, name, 13, INK, weight='700')
        s.text(x + w / 2 - 2, 240, f'{i * 512}–{i * 512 + 511}', 11, DIM, mono=True)
        mix = {'yellow': 'red + green', 'cyan': 'green + blue', 'magenta': 'red + blue', 'white': 'all three'}.get(c)
        if mix:
            s.text(x + w / 2 - 2, 258, mix, 10.5, DIM)
    arrow(s, x0 + 30, 66, x0 + 30 + 8 * w - 6, 66, ADCC)
    tag(s, x0 + 30 + 4 * w, 50, 'ADC reading, 0 to 4095: range = reading / 512', ADCC)
    save(s, 'colour-picker.svg')


# ---------------------------------------------------------------- dice
def dice():
    s = Svg(1000, 290, 'A roll: after SW1, the RGB LED steps through red, green and blue, each step longer than the last, for about two seconds. '
                       'Then it stops, and the four LEDs show the result in binary: 0101 is 5.')
    x = 60
    cols = ['red', 'green', 'blue']
    widths = [18, 20, 23, 26, 30, 35, 41, 48, 57, 68, 82, 100]
    arrow(s, 60, 110, 60, 132, SW1C)
    tag(s, 60, 98, 'SW1', SW1C)
    for i, w in enumerate(widths):
        s.rect(x, 140, w - 3, 36, LED[cols[i % 3]], r=4)
        x += w
    s.add(f"<line x1='60' y1='196' x2='{x}' y2='196' stroke='#8c959f' stroke-width='1.5' marker-end='url(#a)'/>")
    s.text((60 + x) / 2, 214, 'about 2 s: each colour lasts longer than the last', 12.5, DIM)
    s.text(60, 70, 'Rolling: the RGB LED', 14, INK, anchor='start', weight='700')
    rx = x + 70
    s.text(rx + 50, 70, 'Stopped: the result', 14, INK, weight='700')
    s.rect(rx - 20, 120, 150, 76, '#f6f8fa', '#d0d7de', r=10)
    strip(s, rx + 4, 158, '0101', gap=34, r=12)
    s.text(rx + 55, 214, '0101 = 5', 14, INK, weight='700', mono=True)
    arrow(s, x + 8, 158, rx - 28, 158, DIM)
    save(s, 'dice.svg')


# ---------------------------------------------------------------- level meter
def level_meter():
    s = Svg(1000, 330, 'The level meter: the ADC reading picks how many of the four LEDs are lit, from none below 820 to all four from 3277, '
                       'and the RGB LED is green for zero to two LEDs, yellow for three, red for four. The highest LED reached stays lit for 1 s.')
    rows = [('0–819', '0000', 'green'), ('820–1638', '0001', 'green'), ('1639–2457', '0011', 'green'),
            ('2458–3276', '0111', 'yellow'), ('3277–4095', '1111', 'red')]   # level = reading * 5 / 4096
    x0 = 70
    for i, (rng, bits, col) in enumerate(rows):
        x = x0 + i * 180
        s.rect(x, 70, 160, 170, '#f6f8fa', '#d0d7de', r=12)
        s.text(x + 80, 96, rng, 12.5, INK, weight='700', mono=True)
        strip(s, x + 29, 140, bits, gap=34, r=11)
        led(s, x + 80, 196, col, 14)
        s.text(x + 80, 226, f'RGB {col}', 11.5, DIM)
    arrow(s, x0, 50, x0 + 5 * 180 - 20, 50, ADCC)
    tag(s, x0 + 450, 34, 'ADC reading: more LEDs as the knob turns up', ADCC)
    s.text(500, 280, 'Peak hold: when the level drops, the highest LED it reached stays lit for 1 s before it goes out.', 12.5, DIM)
    save(s, 'level-meter.svg')


# ---------------------------------------------------------------- scanner
def scanner():
    s = Svg(1000, 380, 'Left: the bounce pattern, one LED lit, moving 1000, 0100, 0010, 0001, then back 0010, 0100, and again. '
                       'Right: steps per second against the knob, from 2 at a reading of 0 to 20 at 4095, a straight line.')
    frames = ['1000', '0100', '0010', '0001', '0010', '0100']
    s.text(150, 40, 'Bounce: one LED, back and forth', 14, INK, weight='700')
    for i, f in enumerate(frames):
        y = 76 + i * 46
        s.text(46, y, f'step {i + 1}', 12, DIM, anchor='start')
        strip(s, 120, y, f, color='red', gap=34, r=12)
    s.text(150, 360, 'then step 1 again', 12, DIM)
    # graph
    gx, gy, gw, gh = 520, 60, 400, 250
    s.add(f"<line x1='{gx}' y1='{gy + gh}' x2='{gx + gw}' y2='{gy + gh}' stroke='#57606a' stroke-width='1.5'/>")
    s.add(f"<line x1='{gx}' y1='{gy}' x2='{gx}' y2='{gy + gh}' stroke='#57606a' stroke-width='1.5'/>")
    y2, y20 = gy + gh - gh * 2 / 22, gy + gh - gh * 20 / 22
    s.add(f"<line x1='{gx}' y1='{y2:.1f}' x2='{gx + gw}' y2='{y20:.1f}' stroke='{ADCC}' stroke-width='3'/>")
    for v, lab in ((0, '0'), (2048, '2048'), (4095, '4095')):
        x = gx + gw * v / 4095
        s.text(x, gy + gh + 16, lab, 11, DIM, mono=True)
    for v in (2, 10, 20):
        y = gy + gh - gh * v / 22
        s.text(gx - 8, y, str(v), 11, DIM, anchor='end', mono=True)
    s.text(gx + gw / 2, gy + gh + 38, 'ADC reading (the knob)', 12.5, INK, weight='700')
    s.text(gx - 40, gy + gh / 2, 'steps per second', 12.5, INK, weight='700', anchor='middle')
    s.out[-1] = s.out[-1].replace('<text ', f"<text transform='rotate(-90 {gx - 40} {gy + gh / 2})' ", 1)
    s.text(gx + gw / 2, gy - 22, 'Speed follows the knob', 14, INK, weight='700')
    save(s, 'scanner.svg')


# ---------------------------------------------------------------- memory game
def memory():
    s = Svg(1000, 430, 'Left: a third button between PE0 (J2.3) and GND (J2.1), using PE0\'s internal pull-up; SW1 is red, SW2 is green, '
                       'the external button is blue. Right: the board shows a sequence that grows by one colour each round, '
                       'red, then red blue, then red blue green, and you repeat it with the buttons.')
    # wiring: the button
    launchpad(s, 300, 60, 470, 260, [(130, 'PE0', 'J2.3'), (200, 'GND', 'J2.1')])
    bx, by = 140, 165
    s.rect(bx - 36, by - 36, 72, 72, '#3a3f47', r=8)
    s.add(f"<circle cx='{bx}' cy='{by}' r='20' fill='{LED['blue']}' stroke='#1f2328' stroke-width='2'/>")
    s.text(bx, by + 56, 'push button', 12, INK, weight='700')
    s.line([(bx + 36, by - 18), (230, by - 18), (230, 130), (294, 130)], WIRE['data'])
    s.line([(bx + 36, by + 18), (230, by + 18), (230, 200), (294, 200)], WIRE['gnd'])
    s.text(260, 290, 'PE0: input, internal pull-up, falling-edge interrupt', 12, DIM)
    s.text(260, 308, '(GPIOE_Handler). Pressed reads 0, like SW1 and SW2.', 12, DIM)
    # button to colour
    s.text(260, 350, 'The three buttons and their colours', 13, INK, weight='700')
    for i, (name, col) in enumerate((('SW1', 'red'), ('SW2', 'green'), ('PE0', 'blue'))):
        x = 120 + i * 140
        led(s, x, 388, col, 12)
        s.text(x + 22, 388, name, 13, INK, anchor='start', weight='700', mono=True)
    # rounds
    s.text(760, 40, 'Each round adds one colour', 14, INK, weight='700')
    rounds = [['red'], ['red', 'blue'], ['red', 'blue', 'green'], ['red', 'blue', 'green', 'green']]
    for r, seq in enumerate(rounds):
        y = 90 + r * 70
        s.text(590, y, f'round {r + 1}', 12.5, DIM, anchor='start')
        for k, col in enumerate(seq):
            led(s, 680 + k * 48, y, col, 14)
            if k:
                arrow(s, 680 + (k - 1) * 48 + 18, y, 680 + k * 48 - 20, y, '#8c959f', 1.6)
    s.text(760, 380, 'The board shows it, then you repeat it.', 12.5, DIM)
    s.text(760, 398, 'One wrong press: game over.', 12.5, DIM)
    save(s, 'memory.svg')


# ---------------------------------------------------------------- UART command line
def command_line():
    msgs = [('pc', 'red on'), ('lp', 'OK'), ('pc', 'blink blue 250'), ('lp', 'OK  (blue starts blinking)'),
            ('pc', 'status'), ('lp', 'red on, green off, blue blinking 250 ms, SW1 3 SW2 0'), ('pc', 'purple on'), ('lp', 'Unknown colour')]
    s = Svg(1000, 470, 'Commands typed in PuTTY go to the board over UART, and the board answers each one: red on, OK; blink blue 250, OK, '
                       'and blue starts blinking; status, the state of every LED and the button counts; purple on, Unknown colour.')
    xl, xr = 210, 790
    for x, name, sub in ((xl, 'PC: PuTTY', '115200 baud, COM port'), (xr, 'LaunchPad', 'UART0, PA0 and PA1')):
        s.rect(x - 110, 28, 220, 54, '#f6f8fa', '#57606a', r=10)
        s.text(x, 48, name, 14, INK, weight='700')
        s.text(x, 66, sub, 11, DIM)
        s.add(f"<line x1='{x}' y1='82' x2='{x}' y2='450' stroke='#8c959f' stroke-width='2' stroke-dasharray='5 5'/>")
    for i, (who, text) in enumerate(msgs):
        y = 118 + i * 42
        if who == 'pc':
            arrow(s, xl + 6, y, xr - 8, y, SW1C)
            s.text((xl + xr) / 2, y - 12, text + '  (Enter)', 13, SW1C, weight='700', mono=True)
        else:
            arrow(s, xr - 6, y, xl + 8, y, TIMC)
            s.text((xl + xr) / 2, y - 12, text, 12.5, TIMC, weight='700', mono=True)
    save(s, 'command-line.svg')


# ---------------------------------------------------------------- stopwatch
def stopwatch():
    s = Svg(1000, 330, 'The 16x2 LCD reads RUN 01:23.45 on line 1 and LAP2 00:41.07 on line 2. SW1 starts and stops; '
                       'SW2 records a lap while running and resets while stopped.')
    x0, y0 = 120, 50
    s.rect(x0, y0, 520, 170, '#2f6f3e', '#1f4d2b', r=14, sw=3)
    s.rect(x0 + 30, y0 + 30, 460, 110, '#9fd36a', '#5b8f2f', r=6, sw=2)
    for row, text in enumerate(('RUN   01:23.45  ', 'LAP2  00:41.07  ')):
        for col, ch in enumerate(text):
            cx = x0 + 44 + col * 27.5
            cy = y0 + 62 + row * 48
            s.rect(cx - 11, cy - 17, 23, 34, '#8cc458', r=2)
            if ch != ' ':
                s.text(cx + 0.5, cy + 1, ch, 24, '#1d2b12', weight='700', mono=True)
    s.text(x0 + 260, y0 + 196, '16x2 LCD over I2C', 12.5, DIM)
    for i, (name, line1, line2, color) in enumerate((('SW1', 'start / stop', '', SW1C),
                                                    ('SW2', 'lap while running', 'reset while stopped', SW2C))):
        y = 100 + i * 90
        s.rect(720, y - 26, 200, 64, '#f6f8fa', color, r=10, sw=2)
        s.text(740, y - 6, name, 15, color, anchor='start', weight='800', mono=True)
        s.text(740, y + 14, line1, 12.5, INK, anchor='start')
        if line2:
            s.text(740, y + 30, line2, 12.5, INK, anchor='start')
    save(s, 'stopwatch.svg')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    four_leds()
    four_leds('traffic-wiring.svg', ('red', 'yellow', 'green', 'white'), ('car red', 'car yellow', 'car green', 'walk'),
              'The traffic light on PD0 to PD3')
    counter()
    traffic()
    colour_picker()
    dice()
    level_meter()
    scanner()
    memory()
    command_line()
    stopwatch()
