# Quadrature Encoder Interface (QEI)

### What is a quadrature encoder?

An incremental encoder has two outputs, **A** and **B**. Turning the shaft makes each one produce a square wave, with the two shifted by a quarter of a period (90°, hence *quadrature*). The order in which they change gives the direction:

- **Forward:** A changes first, then B.
- **Reverse:** B changes first, then A.

Each full square wave on one output is one **pulse**, and it contains **four edges** (A rises, B rises, A falls, B falls). Counting every edge of both signals gives four times the resolution of counting pulses. The two signals are a 2-bit Gray code: only one of them changes at a time, so a reading is never ambiguous.

![Quadrature signals: turning forward, A leads B and the position counts up on every edge of A and B; turning in reverse, B leads A and the position counts down](/images/exp12/quadrature.svg)

Some encoders add a third output, **index** (I or Z), that pulses once per revolution to mark a home position. The HW-040 doesn't have one.

::: info Why not just use GPIO interrupts?
You could decode A and B in a GPIO interrupt handler (Experiment 6), but every edge would cost an interrupt, and a motor encoder can produce hundreds of thousands of edges per second. The QEI decodes up to a quarter of the system clock (12.5 MHz at 50 MHz) with no CPU time at all, and filters out noise on the way.
:::

### The HW-040 rotary encoder module

The HW-040 (sold also as KY-040) is a mechanical encoder on a small board with five pins:

| Pin | Signal | Connect to |
|:---|:---|:---|
| CLK | Output A | **PC5** (PhA1) |
| DT | Output B | **PC6** (PhB1) |
| SW | Push button, low when pressed | **PC4** (plain GPIO input; only in the Task) |
| + | Supply | **3.3 V** (not 5 V: the pull-ups pull to this pin) |
| GND | Ground | **GND** |

It gives **20 pulses per revolution**, one per click (detent) you feel as you turn it, so with all four edges counted, one turn is $20 \times 4 = 80$ counts, and one click is 4 counts ($4.5°$). The board has 10 kΩ pull-up resistors on CLK, DT, and SW.

::: warning Power it from 3.3 V
The HW-040 pulls its outputs up to whatever is on its **+** pin, so its signals are as high as its supply. PC4 to PC6 would survive 5 V as inputs, but PB0, PB1, PD4 and PD5 wouldn't, and it's a bad habit to drive a 3.3 V chip with 5 V. Use the LaunchPad's **3.3V** header pin.
:::

Because the contacts are mechanical, they **bounce**: one edge can arrive as a few quick transitions. For a quadrature signal this is mostly harmless, because a bounce on one signal while the other is steady counts +1, −1, +1 and settles on the right value. The QEI's input filter removes the shortest glitches.

### The QEI module

The TM4C123GH6PM has two QEI modules. Each has:

- A **position integrator** (`QEIPOS`) that counts up or down on every edge, wrapping at a maximum (`QEIMAXPOS`) or resetting on the index pulse.
- A **direction** bit (`QEISTAT`) for the last movement.
- A **velocity timer** (`QEILOAD`, `QEITIME`) and **velocity counter** (`QEICOUNT`, `QEISPEED`) that count edges in a fixed time window.
- A programmable **input filter**, and an interrupt for the index pulse, the end of each velocity window, a direction change, or a Gray-code error.

| Signal | QEI0 | QEI1 | PCTL value |
|:---|:---|:---|:---|
| PhA | PD6 or PF0 | **PC5** | 6 |
| PhB | PD7 or PF1 | **PC6** | 6 |
| IDX | PD3 or PF4 | PC4 | 6 |

This experiment uses **QEI1 on PC5 and PC6**. QEI0 would need PD7 or PF0, which are both locked pins (they can be the NMI input), and PF0, PF1 and PF4 are already the LaunchPad's button and LEDs.

::: danger PC0 to PC3 are the debugger's pins
Port C's lower four pins carry JTAG, the connection Keil uses to flash and debug the board. Always use read-modify-write on Port C (`|=`, `&= ~`, or masking `PCTL`) so only bits 4 to 6 change. Writing a whole value such as `GPIOC->AFSEL = 0x60` takes JTAG away, and the board then needs an unlock to be flashed again.
:::

#### Position modes

Bit `RESMODE` in `QEICTL` decides when the position goes back to 0:

- **`RESMODE = 0`:** the position counts between 0 and `MAXPOS`. Counting up past `MAXPOS` gives 0; counting down past 0 gives `MAXPOS`. With `MAXPOS = 79` and the HW-040, the position is the knob's angle within one turn.
- **`RESMODE = 1`:** the position resets to 0 on every index pulse. For encoders with an index output; not used here.

With `MAXPOS = 0xFFFFFFFF`, the counter simply wraps like any 32-bit number, and reading it as an `int32_t` gives a signed position: turning back from 0 gives −1, −2, and so on.

#### Measuring speed

With velocity capture on (`VELEN`), the QEI counts edges in a time window of `QEILOAD + 1` system clocks. At the end of each window, it copies the count into `QEISPEED`, clears the counter, and starts the next window. If the window is $f_\text{clock} / f_\text{window}$ clocks long:

$$
\text{QEILOAD} = \frac{f_{\text{clock}}}{f_{\text{window}}} - 1
\qquad
\text{rpm} = \frac{\text{SPEED} \times f_{\text{window}} \times 60}{\text{PPR} \times 4}
$$

**Worked example:** a 100 ms window at 50 MHz is `QEILOAD = 5,000,000 − 1`. If you turn the HW-040 at one revolution per second, the QEI counts 80 edges per second, so `SPEED = 8` in each 100 ms window, and $\text{rpm} = 8 \times 10 \times 60 / 80 = 60$.

`QEISPEED` has no sign: it counts edges in both directions. Use the `DIRECTION` bit in `QEISTAT` for the sign.

::: tip Speed resolution
With a 100 ms window, one edge more or less is $10 \times 60 / 80 = 7.5$ rpm, so the reading jumps in steps of 7.5. A longer window gives finer steps but updates less often. A motor encoder with 1000 pulses per revolution would give steps of 0.15 rpm with the same window.
:::

### QEI Registers

The QEI1 registers are reached as `QEI1->CTL`, `QEI1->POS`, and so on (base `0x4002D000`). Before any of them, enable the module's clock:

#### RCGCQEI — QEI Run Mode Clock Gating

**Register:** `SYSCTL->RCGCQEI` (`0x400FE644`)

Bit 0 enables QEI0 and bit 1 enables QEI1. As for the other peripherals, wait a few cycles after setting it before touching the QEI registers.

#### QEICTL — QEI Control

**Register:** `QEIx->CTL` (`Base + 0x000`)

**QEICTL Register — QEI Control**

| Bits | Field |
| --- | --- |
| 31–20 | reserved |
| 19–16 | FILTCNT |
| 15–14 | reserved |
| 13 | FILTEN |
| 12 | STALLEN |
| 11 | INVI |
| 10 | INVB |
| 9 | INVA |
| 8–6 | VELDIV |
| 5 | VELEN |
| 4 | RESMODE |
| 3 | CAPMODE |
| 2 | SIGMODE |
| 1 | SWAP |
| 0 | ENABLE |

| Bits | Field | Value used here | Meaning |
|:---|:---|:---|:---|
| 19:16 | FILTCNT | `0xF` | Filter samples the inputs every FILTCNT + 2 clocks (17) |
| 13 | FILTEN | 1 | Input filter on: an input must be stable for 3 samples |
| 8:6 | VELDIV | 0 | Divide edges by $2^\text{VELDIV}$ before the velocity counter (for fast motors) |
| 5 | VELEN | 1 | Velocity capture on |
| 4 | RESMODE | 0 | Wrap at `MAXPOS` (1 = reset on index) |
| 3 | CAPMODE | 1 | Count edges of both PhA and PhB (0 = PhA only: half the counts) |
| 2 | SIGMODE | 0 | Quadrature signals (1 = clock and direction) |
| 1 | SWAP | 0 | 1 swaps A and B: flips which way counts as forward |
| 0 | ENABLE | 1, last | Starts the module |

`INVA`, `INVB`, and `INVI` invert an input; `STALLEN` freezes the module while the debugger has the CPU stopped.

::: warning ENABLE can't be cleared
Once `ENABLE` is set, writing 0 to it does nothing; only a reset of the module (`SYSCTL->SRQEI`) or of the board turns it off. Write every other field first and set `ENABLE` last. If you change the configuration and re-flash, the board resets, so this only matters inside one program.
:::

#### QEISTAT — QEI Status

**Register:** `QEIx->STAT` (`Base + 0x004`)

**QEISTAT Register — QEI Status**

| Bits | Field |
| --- | --- |
| 31–2 | reserved |
| 1 | DIRECTION |
| 0 | ERROR |

- **Bit 1 (DIRECTION):** 0 = the last movement was forward (counting up), 1 = reverse.
- **Bit 0 (ERROR):** 1 = A and B changed at the same time, which a valid Gray code never does: noise, a loose wire, or an encoder spinning too fast for the filter.

#### QEIPOS, QEIMAXPOS, QEILOAD, and QEISPEED

**Registers:** `QEIx->POS` (`Base + 0x008`), `QEIx->MAXPOS` (`0x00C`), `QEIx->LOAD` (`0x010`), and `QEIx->SPEED` (`0x01C`)

Each is a single 32-bit value:

| Register | Access | Holds |
|:---|:---|:---|
| `POS` | Read/write | Current position. Write it **after** `ENABLE` to set a starting position. |
| `MAXPOS` | Read/write | Largest position before wrapping (`RESMODE = 0`) |
| `LOAD` | Read/write | Velocity window length minus one, in system clocks |
| `TIME` | Read only | Velocity timer's current value (counts down from `LOAD`) |
| `COUNT` | Read only | Edges so far in the current window |
| `SPEED` | Read only | Edges in the last complete window |

#### QEIINTEN, QEIRIS, and QEIISC — Interrupts

**Registers:** `QEIx->INTEN` (`Base + 0x020`), `QEIx->RIS` (`0x024`), and `QEIx->ISC` (`0x028`)

**QEIINTEN Register — QEI Interrupt Enable**

| Bits | Field |
| --- | --- |
| 31–4 | reserved |
| 3 | INTERROR |
| 2 | INTDIR |
| 1 | INTTIMER |
| 0 | INTINDEX |

The four bits are the same in all three registers: set a bit in `INTEN` to enable that interrupt, read `RIS` to see which events happened, and read `ISC` to see which *enabled* ones happened; writing 1 to a bit in `ISC` clears it, as with the timer interrupts in Experiment 7.

| Bit | Event |
|:---|:---|
| 3 | Gray-code error (`STAT.ERROR`) |
| 2 | Direction changed |
| 1 | Velocity window ended: a new `SPEED` value is ready |
| 0 | Index pulse |

In the NVIC, QEI1 is **interrupt 38** (`QEI1_IRQn`), and its handler is `QEI1_Handler`.
