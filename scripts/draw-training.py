"""Figures for the Training Assignments (training/*.md), as SVGs in public/images/training/.

  four-leds.svg       four LEDs on PD0-PD3 through 330-ohm resistors to GND (or PC4-PC7)
  counter.svg         the 4-bit count on the LEDs: SW1 up, SW2 down, wrapping
  traffic-light.svg   the phases on a time line, with and without the pedestrian button
  colour-picker.svg   the knob's range split into eight colours
  dice.svg            a roll with its step lengths, and the six results in binary
  level-meter.svg     ADC level to bar graph and RGB colour, with the peak LED
  scanner.svg         the scanner's frames, and speed against the knob
  memory.svg          three buttons (PE0-PE2), each with its LED (PD0-PD2), and growing rounds
  pong.svg            LED Pong: the court, the players, a rally speeding up, the score
  morse-timing.svg    Morse timing: HI A on the LED, with dots, dashes and the three gaps in units
  morse-keying.svg    reading SW1: press lengths against 2 units, gaps against 3 and 7
  battleship.svg      a Battleship game in PuTTY, and what the LEDs and buttons do
  asm-bits.svg        Bit Counter: one word's 1 bits counted, and the COUNTS and PARITY results
  asm-sort.svg        Sorting: bubble-sort passes on a small array, swapped pairs marked
  asm-palindrome.svg  Palindrome: two pointers moving inward, skipping spaces, comparing letters
  asm-bases.svg       Number bases: dividing 2026 by 16, remainders pushed, then popped as "7EA"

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
    s = Svg(1000, 420, 'Top: a roll. SW1 starts it; the RGB LED changes colour, red, green, blue, again and again; the first colour lasts 70 ms '
                       'and each one lasts 15% longer than the one before, so the changes slow down; after 12 colours, about 2 s, it stops. '
                       'Bottom: the result, 1 to 6, shown in binary on the four LEDs: 1 is 0001, 2 is 0010, 3 is 0011, 4 is 0100, 5 is 0101, 6 is 0110.')
    s.text(40, 34, '1. The roll: the RGB LED changes colour, slower and slower', 14, INK, anchor='start', weight='700')
    cols = ['red', 'green', 'blue']
    durs = [70 * 1.15 ** k for k in range(12)]
    scale = 0.36
    x0 = 70
    arrow(s, x0, 62, x0, 84, SW1C)
    tag(s, x0 + 4, 54, 'SW1 pressed', SW1C, anchor='start')
    x = x0
    for i, d in enumerate(durs):
        w = d * scale
        s.rect(x, 92, w - 3, 40, LED[cols[i % 3]], r=4)
        if i in (0, 11):
            s.text(x + (w - 3) / 2, 146, f'{d:.0f} ms', 11, DIM, mono=True)
        x += w
    s.text(x0 + 330, 146, 'each one 15% longer', 11, DIM)
    s.add(f"<line x1='{x0}' y1='168' x2='{x}' y2='168' stroke='#8c959f' stroke-width='1.5' marker-end='url(#a)'/>")
    s.text((x0 + x) / 2, 184, '12 colours, each 15% longer than the last: about 2 s in all', 12.5, DIM)
    s.text(x + 14, 112, 'stop', 13, INK, anchor='start', weight='700')
    s.text(40, 236, '2. The result: 1 to 6, in binary on the four LEDs (the RGB LED goes off)', 14, INK, anchor='start', weight='700')
    for n in range(1, 7):
        bx = 50 + (n - 1) * 156
        s.rect(bx, 258, 140, 110, '#f6f8fa', '#d0d7de', r=10)
        strip(s, bx + 19, 298, format(n, '04b'), gap=34, r=11)
        s.text(bx + 70, 334, format(n, '04b'), 13, INK, mono=True)
        s.text(bx + 70, 354, f'= {n}', 13, INK, weight='700')
    s.text(500, 398, 'bit 3 on the left, PD0 (bit 0) on the right', 12, DIM)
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
    s = Svg(1000, 470, 'Left: three push buttons on PE0, PE1 and PE2 (J2.3, J3.7, J3.8), each to GND, and three LEDs, red, green and blue, '
                       'on PD0, PD1 and PD2 (J3.3, J3.4, J3.5), each through a 330 ohm resistor to GND. Each button sits next to its LED. '
                       'Right: the board plays a sequence that grows by one colour each round, and you repeat it with the buttons.')
    s.text(250, 34, 'The game board: three buttons, each with its LED', 14, INK, weight='700')
    trio = (('red', 'PD0', 'J3.3', 'PE0', 'J2.3'), ('green', 'PD1', 'J3.4', 'PE1', 'J3.7'), ('blue', 'PD2', 'J3.5', 'PE2', 'J3.8'))
    for i, (col, lp, lj, bp, bj) in enumerate(trio):
        x = 100 + i * 150
        led(s, x, 90, col, 18)
        s.text(x, 128, f'{lp} ({lj})', 11.5, INK, mono=True)
        s.text(x, 144, 'through 330 Ω', 10.5, DIM)
        s.rect(x - 34, 176, 68, 68, '#3a3f47', r=8)
        s.add(f"<circle cx='{x}' cy='210' r='19' fill='{LED[col]}' stroke='#1f2328' stroke-width='2'/>")
        s.text(x, 262, f'{bp} ({bj})', 11.5, INK, mono=True)
        s.text(x, 278, 'to GND', 10.5, DIM)
    s.text(250, 316, 'Each LED: pin, 330 Ω resistor, LED, GND. A 1 lights it.', 12, DIM)
    s.text(250, 334, 'Each button: pin, button, GND. Internal pull-up, so a', 12, DIM)
    s.text(250, 352, 'pressed button reads 0: falling-edge interrupt, GPIOE_Handler.', 12, DIM)
    s.text(770, 34, 'Each round adds one colour', 14, INK, weight='700')
    rounds = [['red'], ['red', 'blue'], ['red', 'blue', 'green'], ['red', 'blue', 'green', 'green'],
              ['red', 'blue', 'green', 'green', 'red']]
    for r, seq in enumerate(rounds):
        y = 86 + r * 62
        s.text(580, y, f'round {r + 1}', 12.5, DIM, anchor='start')
        for k, col in enumerate(seq):
            led(s, 666 + k * 50, y, col, 14)
            if k:
                arrow(s, 666 + (k - 1) * 50 + 18, y, 666 + k * 50 - 20, y, '#8c959f', 1.6)
    s.text(770, 410, 'The board plays the sequence on the LEDs,', 12.5, DIM)
    s.text(770, 428, 'then you repeat it on the buttons.', 12.5, DIM)
    s.text(770, 446, 'One wrong press: game over.', 12.5, DIM)
    save(s, 'memory.svg')


def pong():
    s = Svg(1000, 440, 'LED Pong. The four LEDs are the court and the lit LED is the ball, moving one LED per step. SW1 is the left player and '
                       'returns the ball when it is on the left LED (PD3); SW2 is the right player at PD0. A return speeds the ball up by 10%. '
                       'Missing it, or pressing when the ball is not on your LED, gives the other player the point, shown on the RGB LED: red '
                       'for the left player, blue for the right. The knob sets the starting speed. First to 5 wins.')
    s.text(500, 34, 'The court: four LEDs, one ball', 14, INK, weight='700')
    xs = [380, 460, 540, 620]
    for i, x in enumerate(xs):
        s.rect(x - 32, 70, 64, 64, '#f6f8fa', '#d0d7de', r=10)
        led(s, x, 102, 'yellow' if i == 1 else 'off', 17)
        s.text(x, 150, f'PD{3 - i}', 12, DIM, mono=True)
    arrow(s, xs[1] + 4, 168, xs[2] - 4, 168, TIMC)
    tag(s, (xs[1] + xs[2]) / 2 + 150, 168, 'ball: one LED per time-out', TIMC, anchor='middle')
    for x, name, side, col in ((xs[0], 'SW1', 'left', SW1C), (xs[3], 'SW2', 'right', SW2C)):
        bx = x - 170 if side == 'left' else x + 170
        s.rect(bx - 60, 72, 120, 60, '#f6f8fa', col, r=10, sw=2)
        s.text(bx, 92, name, 15, col, weight='800', mono=True)
        s.text(bx, 114, f'{side} player', 12, INK)
        if side == 'left':
            arrow(s, bx + 62, 102, x - 38, 102, col)
        else:
            arrow(s, bx - 62, 102, x + 38, 102, col)
    s.text(500, 200, 'Press while the ball is on your LED: it comes back, 10% faster.', 13, INK)
    s.text(500, 220, 'Too late, or too early: the other player scores.', 13, INK)
    # speed over a rally
    s.text(260, 250, 'A rally gets faster', 14, INK, weight='700')
    for k in range(7):
        w = 90 * 0.9 ** k
        x = 60 + sum(90 * 0.9 ** j for j in range(k)) * 1.0 + k * 6
        s.rect(x, 272, w, 26, '#e7f5ec' if k % 2 else '#fff4c2', '#8c959f', r=4, sw=1)
        s.text(x + w / 2, 285, f'{w * 4:.0f}' if k in (0, 1, 6) else '', 10.5, DIM, mono=True)
    s.text(260, 316, 'time per step, ms: the knob sets the first, each return takes 10% off', 12, DIM)
    # score
    s.text(760, 250, 'The score on the RGB LED', 14, INK, weight='700')
    for i, (col, text) in enumerate((('red', 'left player scored'), ('blue', 'right player scored'), ('magenta', "the winner's colour blinks"))):
        y = 286 + i * 34
        led(s, 640, y, col, 12)
        s.text(664, y, text, 12.5, INK, anchor='start')
    s.text(500, 412, 'First to 5 points wins. The player who lost the point serves with their button.', 12.5, DIM)
    save(s, 'pong.svg')


# ---------------------------------------------------------------- Morse code transceiver
MORSE = {'H': '....', 'I': '..', 'A': '.-', 'N': '-.', 'E': '.'}

def morse_timing():
    s = Svg(1000, 280, 'Morse timing for the text HI A on the LED, in units. H is four dots, I two dots, A a dot and a dash. '
                       'A dot is on for 1 unit and a dash for 3. Inside a letter the LED is off for 1 unit between elements, '
                       'between letters for 3 units, and between words for 7. The knob sets one unit between 60 and 240 ms.')
    # (on?, units, letter) for HI A
    seq = []
    for wi, word in enumerate(['HI', 'A']):
        if wi:
            seq.append((False, 7, 'word'))
        for li, ch in enumerate(word):
            if li:
                seq.append((False, 3, 'letter'))
            for ei, el in enumerate(MORSE[ch]):
                if ei:
                    seq.append((False, 1, 'inner'))
                seq.append((True, 1 if el == '.' else 3, ch))
    u, x0, hi, lo = 36, 50, 120, 170
    total = sum(n for _, n, _ in seq)
    s.text(500, 30, 'Sending "HI A": the green LED over time', 14, INK, weight='700')
    for k in range(total + 1):                                     # unit grid
        s.add(f"<line x1='{x0 + k * u}' y1='{hi - 8}' x2='{x0 + k * u}' y2='{lo + 8}' stroke='#eaeef2' stroke-width='1'/>")
    pts, x = [(x0, lo)], x0
    letters = {}
    for on, n, what in seq:
        y = hi if on else lo
        pts += [(x, y), (x + n * u, y)]
        if on:
            s.rect(x, hi, n * u, lo - hi, '#30a46c33')
            letters.setdefault(what, [x, x + n * u])[1] = x + n * u
        x += n * u
    pts.append((x, lo))
    s.line(pts, '#30a46c', w=3)
    s.text(x0 - 12, hi, 'on', 11.5, DIM, anchor='end')
    s.text(x0 - 12, lo, 'off', 11.5, DIM, anchor='end')
    for ch, (a1, a2) in letters.items():
        s.text((a1 + a2) / 2, 84, ch, 18, INK, weight='800', mono=True)
        s.add(f"<line x1='{a1}' y1='98' x2='{a2}' y2='98' stroke='#8c959f' stroke-width='1.5'/>")
    # labels under chosen pieces
    x, marks = x0, []
    for i, (on, n, what) in enumerate(seq):
        marks.append((x, x + n * u, on, n, what))
        x += n * u
    def brace(a1, a2, text, col, row):
        y = 200 + row * 46
        s.add(f"<path d='M{a1 + 2},{y - 8} L{a1 + 2},{y} L{a2 - 2},{y} L{a2 - 2},{y - 8}' fill='none' stroke='{col}' stroke-width='2'/>")
        s.text((a1 + a2) / 2, y + 16, text, 12, col, weight='700')
    first = marks[0]
    brace(first[0], first[1], 'dot: 1', '#30a46c', 0)
    inner = next(m for m in marks if m[4] == 'inner')
    brace(inner[0], inner[1], 'gap: 1', DIM, 1)
    letter = next(m for m in marks if m[4] == 'letter')
    brace(letter[0], letter[1], 'between letters: 3', TIMC, 0)
    word = next(m for m in marks if m[4] == 'word')
    brace(word[0], word[1], 'between words: 7', SW2C, 0)
    dash = [m for m in marks if m[2] and m[3] == 3][0]
    brace(dash[0], dash[1], 'dash: 3', '#30a46c', 0)
    s.text(500, 262, 'One square is one unit. The knob sets the unit: 60 ms (20 words per minute) to 240 ms (5 words per minute).', 12.5, DIM)
    save(s, 'morse-timing.svg')


def morse_keying():
    s = Svg(1000, 330, 'Reading Morse from SW1, in units. A press shorter than 2 units is a dot, 2 units or longer a dash. '
                       'After a release, a gap of 3 units ends the letter and the board prints it; a gap of 7 units also prints a space. '
                       'In the example, a long press then a short one, then a 3-unit pause, prints N; one short press then a long pause prints E and a space.')
    u, x0, top, bot = 40, 70, 110, 150
    # (press start, press length) in units; then decisions
    presses = [(0.4, 3.3), (4.9, 0.8), (9.6, 0.9)]
    total = 21.5
    s.text(500, 30, 'Tapping "N E" on SW1, and what the board decides', 14, INK, weight='700')
    for k in range(int(total) + 1):
        s.add(f"<line x1='{x0 + k * u}' y1='{top - 10}' x2='{x0 + k * u}' y2='{bot + 10}' stroke='#eaeef2' stroke-width='1'/>")
    pts = [(x0, bot)]
    for a, n in presses:
        xa, xb = x0 + a * u, x0 + (a + n) * u
        pts += [(xa, bot), (xa, top), (xb, top), (xb, bot)]
        s.rect(xa, top, xb - xa, bot - top, '#c2410c22')
        kind, col = ('dash', SW1C) if n >= 2 else ('dot', '#30a46c')
        s.text((xa + xb) / 2, top - 22, f'{kind} ({n:g} units)', 12, col, weight='700')
    pts.append((x0 + total * u, bot))
    s.line(pts, SW1C, w=3)
    s.text(x0 - 12, top, 'held', 11.5, DIM, anchor='end')
    s.text(x0 - 12, bot, 'up', 11.5, DIM, anchor='end')
    # the 2-unit rule on the first press
    a, n = presses[0]
    xa = x0 + a * u
    s.add(f"<line x1='{xa + 2 * u}' y1='{top - 6}' x2='{xa + 2 * u}' y2='{bot + 6}' stroke='{SW1C}' stroke-width='2' stroke-dasharray='4 3'/>")
    s.text(xa + 2 * u, bot + 22, '2 units', 11.5, SW1C, weight='700')
    # gaps after a release: 3 units -> letter, 7 units -> space
    def mark(x, text, col, y):
        s.add(f"<line x1='{x}' y1='{bot + 6}' x2='{x}' y2='{y - 14}' stroke='{col}' stroke-width='2'/>")
        s.add(f"<circle cx='{x}' cy='{bot}' r='5' fill='{col}'/>")
        s.text(x, y, text, 12.5, col, weight='700')
    r2 = presses[1][0] + presses[1][1]
    mark(x0 + (r2 + 3) * u, '3 units: print N', TIMC, 218)
    r3 = presses[2][0] + presses[2][1]
    mark(x0 + (r3 + 3) * u, '3 units: print E', TIMC, 218)
    mark(x0 + (r3 + 7) * u, '7 units: print a space', SW2C, 252)
    # the gap inside N stays short
    g1 = presses[0][0] + presses[0][1]
    s.text(x0 + (g1 + presses[1][0]) / 2 * u, bot + 22, 'short gap', 11.5, DIM)
    s.text(500, 284, 'PuTTY shows:  N E', 14, INK, weight='700', mono=True)
    s.text(500, 312, 'Measure every press and every gap in milliseconds with the 1 ms SysTick tick, then compare them with the unit.', 12.5, DIM)
    save(s, 'morse-keying.svg')


# ---------------------------------------------------------------- Battleship over UART
def battleship():
    s = Svg(1000, 470, 'Battleship over UART. Left: PuTTY shows the 6 by 6 grid, rows A to F and columns 1 to 6, after a few shots: dots are '
                       'cells not shot yet, o is a miss, X is a hit. The player typed C4 and the board answered hit, then C5 and the board '
                       'answered hit and sunk, 2 ships left, 11 shots left. Right: the four LEDs show the shots left in binary, 1011 for 11; '
                       'the RGB LED flashes red for a hit and blue for a miss; SW1 starts a new game and SW2 reveals the ships; the knob '
                       'sets the number of shots, 10 to 15, for the next game.')
    # the terminal
    x0, y0, w, h = 40, 40, 470, 400
    s.rect(x0, y0, w, h, '#1e2329', '#0d1117', r=10, sw=2)
    s.rect(x0, y0, w, 30, '#2d333b', r=10)
    s.rect(x0, y0 + 20, w, 10, '#2d333b')
    s.text(x0 + w / 2, y0 + 15, 'COM3 - PuTTY', 12, '#adbac7', weight='700')
    grid = ['......', '.o....', '.o.XX.', '......', '...o..', 'o.....']
    lines = [('> C4', '#e6edf3'), ('hit', '#ff7b72'), ('> C5', '#e6edf3'), ('hit and sunk! 2 ships left', '#ff7b72'),
             ('', None), ('header', None)]
    lines += [(f'{"ABCDEF"[r]}  ' + ' '.join(grid[r]), None) for r in range(6)]
    lines += [('', None), ('11 shots left', '#e6edf3'), ('> _', '#e6edf3')]
    for i, (t, col) in enumerate(lines):
        y = y0 + 54 + i * 22
        if col:
            s.text(x0 + 22, y, t, 15, col, anchor='start', mono=True)
            continue
        if not t:
            continue
        if t == 'header':                                                       # column numbers over the cells
            for k in range(6):
                s.text(x0 + 22 + (3 + 2 * k) * 9.03, y, str(k + 1), 15, '#7d8590', anchor='start', mono=True)
            continue
        s.text(x0 + 22, y, t[:3], 15, '#7d8590', anchor='start', mono=True)        # row letter
        for k, ch in enumerate(t[3:].split(' ')):
            c = {'X': '#ff7b72', 'o': '#79c0ff'}.get(ch, '#545d68')
            s.text(x0 + 22 + (3 + 2 * k) * 9.03, y, ch, 15, c, anchor='start', mono=True, weight='700' if ch in 'Xo' else '400')
    # legend under the terminal
    for i, (ch, col, what) in enumerate((('.', '#545d68', 'not shot'), ('o', '#3e63dd', 'miss'), ('X', '#e5484d', 'hit'))):
        x = x0 + 40 + i * 150
        s.text(x, 455, ch, 15, col, mono=True, weight='800')
        s.text(x + 16, 455, what, 12.5, INK, anchor='start')
    # the board side
    bx = 580
    s.text(bx, 70, 'Shots left, in binary', 14, INK, anchor='start', weight='700')
    strip(s, bx + 20, 110, '1011', 'green', gap=46, labels=['PD3', 'PD2', 'PD1', 'PD0'], r=14)
    s.text(bx + 210, 110, '= 11', 15, INK, anchor='start', weight='700', mono=True)
    s.text(bx, 180, 'The RGB LED, for 300 ms after a shot', 14, INK, anchor='start', weight='700')
    for i, (col, what) in enumerate((('red', 'hit'), ('blue', 'miss'))):
        led(s, bx + 20 + i * 150, 218, col, 13)
        s.text(bx + 42 + i * 150, 218, what, 12.5, INK, anchor='start')
    s.text(bx, 262, 'At the end: green blinks for a win, red for out of shots', 12.5, DIM, anchor='start')
    for i, (name, what, col) in enumerate((('SW1', 'new game', SW1C), ('SW2', 'reveal the ships', SW2C))):
        y = 310 + i * 56
        s.rect(bx, y - 20, 170, 42, '#f6f8fa', col, r=10, sw=2)
        s.text(bx + 16, y, name, 15, col, anchor='start', weight='800', mono=True)
        s.text(bx + 64, y, what, 12.5, INK, anchor='start')
    s.text(bx, 428, 'The knob: 10 to 15 shots, read when SW1 starts a game', 12.5, ADCC, anchor='start', weight='700')
    save(s, 'battleship.svg')

# ---------------------------------------------------------------- assembly: bit counter and parity
ASMW = [0x0000000F, 0x80000001, 0x12345678, 0x00000007, 0xFFFFFFFF, 0x00000000, 0xF0000001]
HIL, LOWC, BOX = '#0f766e', '#f6f8fa', '#d0d7de'


def asm_bits():
    w = 0x12345678
    s = Svg(1000, 430, 'Top: the word 0x12345678 as 32 bits, bit 31 on the left; its 13 one bits are highlighted, '
                       '13 is odd, so its parity bit is 1. Bottom: the results for the seven test words, the count of one bits '
                       'stored as a byte in COUNTS, and each word\'s parity as one bit of PARITY: word 0 in bit 0.')
    s.text(40, 30, '1. Count the 1 bits of one word: 0x12345678', 14, INK, anchor='start', weight='700')
    x0, bw = 44, 28.5
    for i in range(32):
        bit = (w >> (31 - i)) & 1
        x = x0 + i * bw + (i // 4) * 4
        s.rect(x, 52, bw - 3, 36, HIL if bit else LOWC, BOX, r=4)
        s.text(x + (bw - 3) / 2, 70, str(bit), 14, '#fff' if bit else DIM, mono=True, weight='700')
        if i % 4 == 0:
            s.text(x + 2 * bw - 4, 100, f'{(w >> (28 - i)) & 0xF:X}', 12, DIM, mono=True)
    s.text(x0, 122, 'bit 31', 11, DIM, anchor='start', mono=True)
    s.text(x0 + 32 * bw + 28, 122, 'bit 0', 11, DIM, anchor='end', mono=True)
    s.text(500, 150, '13 ones: an odd number, so this word\'s parity bit is 1', 13, HIL, weight='700')
    s.text(40, 196, '2. The results for the seven test words', 14, INK, anchor='start', weight='700')
    heads = ['word', 'value', 'ones', 'parity']
    xs = [70, 220, 380, 500]
    for x, h in zip(xs, heads):
        s.text(x, 222, h, 12.5, DIM, weight='700')
    for k, v in enumerate(ASMW):
        y = 246 + k * 24
        n = bin(v).count('1')
        s.text(xs[0], y, str(k), 12.5, INK, mono=True)
        s.text(xs[1], y, f'0x{v:08X}', 12.5, INK, mono=True)
        s.text(xs[2], y, str(n), 12.5, INK, mono=True)
        s.text(xs[3], y, str(n % 2), 12.5, HIL if n % 2 else INK, mono=True, weight='700' if n % 2 else '400')
    par = sum((bin(v).count('1') % 2) << k for k, v in enumerate(ASMW))
    bx = 610
    s.text(bx, 222, 'PARITY: one bit per word', 12.5, DIM, anchor='start', weight='700')
    for i in range(7):
        bit = (par >> (6 - i)) & 1
        s.rect(bx + i * 44, 240, 38, 38, HIL if bit else LOWC, BOX, r=5)
        s.text(bx + i * 44 + 19, 259, str(bit), 15, '#fff' if bit else DIM, mono=True, weight='700')
        s.text(bx + i * 44 + 19, 292, f'w{6 - i}', 11, DIM, mono=True)
    s.text(bx, 324, f'PARITY = 0x{par:02X}   (bits 31–7 are 0)', 13, INK, anchor='start', mono=True)
    s.text(bx, 352, f'TOTAL  = {sum(bin(v).count("1") for v in ASMW)}   (all the ones added up)', 13, INK, anchor='start', mono=True)
    save(s, 'asm-bits.svg')


# ---------------------------------------------------------------- assembly: bubble sort
def asm_sort():
    a = [5, -2, 9, 0, 3]
    rows = [('start', a[:], set())]
    n = len(a)
    for p in range(n - 1):
        sw = set()
        for j in range(n - 1 - p):
            if a[j] > a[j + 1]:
                a[j], a[j + 1] = a[j + 1], a[j]
                sw |= {j, j + 1}
        rows.append((f'pass {p + 1}', a[:], sw, n - 1 - p))
    s = Svg(900, 90 + 62 * len(rows), 'Bubble sort on 5, -2, 9, 0, 3, smallest first. Each pass compares neighbours left to right and swaps '
                                       'a pair that is in the wrong order (marked), so the biggest remaining value moves to the end, where it stays '
                                       '(shaded). Pass 1 gives -2 5 0 3 9, pass 2 gives -2 0 3 5 9, passes 3 and 4 swap nothing.')
    s.text(40, 32, 'Each pass walks the array once and swaps neighbours that are out of order (signed: -2 is smaller than 0)', 13.5, INK, anchor='start', weight='700')
    for r, row in enumerate(rows):
        y = 70 + r * 62
        s.text(110, y + 22, row[0], 13, DIM, anchor='end', weight='700')
        vals, sw = row[1], row[2]
        done = n - row[3] + 1 if len(row) > 3 else n + 1
        for i, v in enumerate(vals):
            x = 140 + i * 74
            fill = '#ffedd5' if i in sw else ('#e6f4ea' if i >= (row[3] if len(row) > 3 else n) else LOWC)
            s.rect(x, y, 64, 44, fill, '#c2410c' if i in sw else BOX, r=6, sw=2 if i in sw else 1.2)
            s.text(x + 32, y + 22, str(v), 16, INK, mono=True, weight='700')
        if len(row) > 3:
            s.text(140 + 5 * 74 + 20, y + 22, 'swapped: ' + (', '.join(str(vals[i]) for i in sorted(sw)) if sw else 'nothing'), 12.5, DIM, anchor='start')
    y = 70 + len(rows) * 62
    s.rect(140, y, 18, 18, '#ffedd5', '#c2410c', r=3, sw=2)
    s.text(166, y + 9, 'moved in this pass', 12, DIM, anchor='start')
    s.rect(330, y, 18, 18, '#e6f4ea', BOX, r=3)
    s.text(356, y + 9, 'in its final place', 12, DIM, anchor='start')
    save(s, 'asm-sort.svg')


# ---------------------------------------------------------------- assembly: palindrome
def asm_palindrome():
    t = 'Never odd or even'
    s = Svg(1000, 330, 'The string "Never odd or even" as bytes with their indexes. A left pointer starts at the first character '
                       'and a right pointer at the last; each step skips spaces, turns both letters into capitals, and compares them: '
                       'N with N, E with E, V with V, and so on. They meet in the middle with every pair equal, so it is a palindrome.')
    s.text(40, 30, 'Two pointers, one from each end: skip spaces, compare the letters as capitals, move inward', 14, INK, anchor='start', weight='700')
    x0, bw = 40, 53
    for i, c in enumerate(t + '\0'):
        x = x0 + i * bw
        sp = c == ' '
        s.rect(x, 70, bw - 5, 44, '#f6f8fa' if not sp else '#ffffff', BOX, r=5, dash='4 3' if sp else None)
        s.text(x + (bw - 5) / 2, 92, '0' if c == '\0' else ('space' if sp else c), 11 if sp or c == '\0' else 17, DIM if sp or c == '\0' else INK, mono=True, weight='700')
        s.text(x + (bw - 5) / 2, 128, str(i), 11, DIM, mono=True)
    letters = [i for i, c in enumerate(t) if c != ' ']
    pairs = [(letters[k], letters[-1 - k]) for k in range(len(letters) // 2)]
    cols = ['#c2410c', '#7c3aed', '#0f766e', '#2563eb', '#be185d', '#a16207', '#4d7c0f']
    for k, (l, r) in enumerate(pairs):
        xl, xr = x0 + l * bw + (bw - 5) / 2, x0 + r * bw + (bw - 5) / 2
        y = 152 + k * 18
        s.line([(xl, 132 + 6), (xl, y), (xr, y), (xr, 132 + 6)], cols[k % len(cols)], w=2)
        s.rect(xr + 6, y - 8, 46, 16, '#ffffff')
        s.text(xr + 8, y, f'{t[l].upper()} = {t[r].upper()}', 11, cols[k % len(cols)], anchor='start', weight='700', mono=True)
    s.text(500, 300, 'Every pair matches and the pointers meet: R0 = 1. One mismatch anywhere: R0 = 0.', 13, INK, weight='700')
    save(s, 'asm-palindrome.svg')


# ---------------------------------------------------------------- assembly: number bases
def asm_bases():
    s = Svg(1000, 360, 'Converting 2026 to base 16. Left: divide by 16 again and again; 2026 / 16 = 126 remainder 10, which is the digit A; '
                       '126 / 16 = 7 remainder 14, the digit E; 7 / 16 = 0 remainder 7; stop at 0. Each digit is pushed as it is found, '
                       'last digit first. Right: popping them gives 7, E, A, so the text is "7EA" followed by a 0 byte.')
    s.text(40, 30, '1. Divide by the base until the value is 0; each remainder is one digit', 14, INK, anchor='start', weight='700')
    steps = [(2026, 126, 10, 'A'), (126, 7, 14, 'E'), (7, 0, 7, '7')]
    for k, (v, q, r, d) in enumerate(steps):
        y = 74 + k * 58
        s.text(60, y, f'{v} / 16', 15, INK, anchor='start', mono=True)
        s.text(190, y, f'= {q}', 15, INK, anchor='start', mono=True)
        s.text(270, y, f'remainder {r}', 15, INK, anchor='start', mono=True)
        arrow(s, 428, y, 462, y, DIM, 2)
        s.rect(470, y - 18, 40, 36, '#ffedd5', '#c2410c', r=6, sw=2)
        s.text(490, y, d, 17, INK, mono=True, weight='700')
        s.text(526, y, f'PUSH', 12.5, '#c2410c', anchor='start', weight='700', mono=True)
    s.text(60, 250, 'Quotient 0: stop. Digits come out last first: A, then E, then 7.', 12.5, DIM, anchor='start')
    s.text(60, 274, "Remainders 0–9 become '0'–'9' (add 48); 10–15 become 'A'–'F' (add 55)", 12.5, DIM, anchor='start')
    sx = 660
    s.text(sx, 30, '2. The stack, then POP', 14, INK, anchor='start', weight='700')
    for k, d in enumerate(['7', 'E', 'A']):
        y = 60 + k * 44
        s.rect(sx, y, 90, 38, '#f6f8fa', BOX, r=5)
        s.text(sx + 45, y + 19, d, 17, INK, mono=True, weight='700')
    arrow(s, sx + 140, 79, sx + 100, 79, DIM, 2)
    s.text(sx + 148, 79, 'SP: popped first', 12, DIM, anchor='start')
    s.text(sx + 100, 167, 'pushed first', 12, DIM, anchor='start')
    s.text(sx, 210, 'Popped in order, stored with STRB:', 12.5, DIM, anchor='start')
    for k, c in enumerate(['7', 'E', 'A', '0']):
        x = sx + k * 52
        s.rect(x, 228, 46, 40, '#e6f4ea' if c != '0' else '#ffffff', BOX, r=5)
        s.text(x + 23, 248, c, 17 if c != '0' else 12, INK if c != '0' else DIM, mono=True, weight='700')
    s.text(sx, 290, 'BUF = "7EA", then a 0 byte; R0 = 3', 13, INK, anchor='start', mono=True, weight='700')
    save(s, 'asm-bases.svg')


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
    pong()
    morse_timing()
    morse_keying()
    battleship()
    asm_bits()
    asm_sort()
    asm_palindrome()
    asm_bases()
