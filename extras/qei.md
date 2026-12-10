---
title: "Quadrature Encoder Interface (QEI)"
description: "Read a rotary encoder in hardware with the TM4C123's Quadrature Encoder Interface: track position and direction, measure speed with the velocity timer, and use an HW-040 knob as a PWM dimmer."
outline: deep
lastUpdated: true
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=1305"
short: "QEI"
order: 3
manual: "/extras/encs4110_qei.pdf"
---

# Quadrature Encoder Interface (QEI)

This experiment reads a **rotary encoder**, the knob used for volume controls and menus, and the sensor on the shaft of most robot and industrial motors. The TM4C123 has a dedicated peripheral for it, the **Quadrature Encoder Interface (QEI)**, which decodes the encoder's two signals in hardware: it keeps the position, knows which way the shaft last turned, and measures how fast it's turning, all without CPU time. You will wire an HW-040 encoder module to QEI1, read its position and speed, and use it as a dimmer for the PWM output from the [PWM experiment](/extras/pwm).

::: warning In development
This experiment is new and isn't in the lab manual yet. If something on this page doesn't match what you see on the board, tell your instructor.
:::

## Objectives

- Explain how two quadrature signals encode both position and direction.
- Route the encoder's signals to QEI1 with `AFSEL` and `PCTL`, changing only the Port C pins you use, never the JTAG pins.
- Configure `QEICTL` and `QEIMAXPOS`, and read the position from `QEIPOS` and the direction from `QEISTAT`.
- Measure speed with the velocity timer (`QEILOAD`, `QEISPEED`) and its interrupt, and convert it to rpm.
- Use the knob as a dimmer: count whole clicks, change a PWM duty cycle by a step that depends on the speed, and switch the light with the knob's debounced button.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in the [QEI theory (PDF)](/extras/encs4110_qei.pdf).

- **A quadrature encoder** gives two square waves, A and B, a quarter of a period apart. Which one leads tells the direction, and counting edges tells how far it turned. The HW-040 gives 20 pulses per turn, one per click; counting the edges of both A and B gives **4 counts per click, 80 per turn**.
- **QEI1** decodes A and B in hardware: it keeps the position in `POS`, the direction of the last edge in bit 1 of `STAT` (1 = reverse), and counts edges per time window for the speed.
- **Pins:** PC5 = PhA1 (the HW-040's CLK) and PC6 = PhB1 (DT), with 6 in their `PCTL` fields. **Port C is shared with the debugger:** change only bits 5 and 6 (use `|=` and masks), never write a whole Port C register with `=`.
- **Setup, in order:** clocks (`RCGCGPIO` bit 2, `RCGCQEI` bit 1); PC5 and PC6: `AFSEL`, `PCTL`, `PUR`, `DEN`; then `CTL` with `CAPMODE` (bit 3, both channels) and the filter (`FILTEN`, bit 13, and `FILTCNT`, bits 19:16); `MAXPOS`; set `ENABLE` (bit 0) **last**: it can't be cleared again; write `POS` only after it.
- **Speed:** with `VELEN` (bit 5) set, the QEI counts edges for `LOAD + 1` clocks and copies the count into `SPEED`. With a 100 ms window:

$$
\text{rpm} = \frac{\text{SPEED} \times 10 \times 60}{80}
$$

  `SPEED` has no sign: `STAT` gives the direction. Bit 1 of `INTEN` interrupts at the end of each window; the handler is `QEI1_Handler` and clears it by writing 1 to bit 1 of `ISC`.
:::

## Examples

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, choosing **C**, and make sure its blinking-LED test works. Each example is a new `main.c`. `SystemInit` sets the clock to 50 MHz before `main` runs.
:::

Connect the HW-040 to the LaunchPad with jumper wires:

| HW-040 | LaunchPad | Signal |
| --- | --- | --- |
| `CLK` | **PC5** | PhA1, encoder A |
| `DT` | **PC6** | PhB1, encoder B |
| `SW` | | Only the Task uses it |
| `+` | **3.3V** | Supply for the pull-ups |
| `GND` | **GND** | |

PC5 and PC6 are on the J4 header. Double-check you're on **PC**5 and **PC**6, not PB5 and PB6.

### Example 1: Position and direction

Read the knob's position within one turn, in counts, clicks, and degrees, and show the direction it last moved on the LEDs: green forward, red reverse. QEI1 does all the counting; the program only reads registers. Watch `position`, `clicks` and `angle` in the Watch window.

::: code-group
<<< @/snippets/extras/qei/ex1.c{c} [main.c]
<<< @/snippets/extras/qei/ex1_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: Clocks**

```c
SYSCTL->RCGCGPIO |= (1 << 2) | (1 << 5);
SYSCTL->RCGCQEI  |= (1 << 1);
while ((SYSCTL->PRGPIO & 0x24) != 0x24);
while ((SYSCTL->PRQEI  & (1 << 1)) == 0);
```

Port C holds the encoder pins and Port F the LEDs. Their bits together are `0x24` (bits 2 and 5), so one `while` waits for both. QEI1's clock is bit 1 of `RCGCQEI`.

**Step 2: Hand PC5 and PC6 to QEI1**

```c
GPIOC->AFSEL |= (1 << 5) | (1 << 6);
GPIOC->PCTL   = (GPIOC->PCTL & ~(0xFF << 20)) | (0x66 << 20);
GPIOC->PUR   |= (1 << 5) | (1 << 6);
GPIOC->DEN   |= (1 << 5) | (1 << 6);

GPIOF->DIR |= (1 << 1) | (1 << 3);
GPIOF->DEN |= (1 << 1) | (1 << 3);
```

Only bits 5 and 6 change: every write is `|=` or masked, because PC0 to PC3 are the debugger's pins. 6 in both `PCTL` fields (bits 27:20) picks PhA1 and PhB1. The pull-ups are a backup for encoders without their own. PF1 and PF3 become outputs for the LEDs.

**Step 3: Start the position counter**

```c
QEI1->CTL    = (0xF << 16) | (1 << 13) | (1 << 3);
QEI1->MAXPOS = 80 - 1;
QEI1->CTL   |= (1 << 0);
QEI1->POS    = 0;
```

Everything goes into `CTL` **before** `ENABLE`, which can't be cleared afterwards: the input filter (bits 19:16 and 13) for the bouncy contacts, and `CAPMODE` (bit 3) to count both channels' edges, 4 per click. `MAXPOS = 79` keeps the position within one turn: forward past 79 gives 0, back past 0 gives 79. `POS` can only be written after `ENABLE`.

**Step 4: Read it**

```c
while (1)
{
    position = QEI1->POS;
    clicks   = position / 4;
    angle    = position * 360 / 80;

    if (QEI1->STAT & (1 << 1))
        GPIOF->DATA = (GPIOF->DATA & ~(1 << 3)) | (1 << 1);
    else
        GPIOF->DATA = (GPIOF->DATA & ~(1 << 1)) | (1 << 3);
}
```

The QEI counts every edge in hardware, so the loop only reads `POS` and works out clicks and degrees. Bit 1 of `STAT` is the direction of the **last** edge, so the LED keeps its colour when the knob stops.
:::

### Example 2: Speed

Add the speed, in rpm, measured ten times a second, negative in reverse. Add `rpm` to the Watch window.

::: code-group
<<< @/snippets/extras/qei/ex2.c{c} [main.c]
<<< @/snippets/extras/qei/ex2_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: The speed handler**

```c
void QEI1_Handler(void)
{
    QEI1->ISC = (1 << 1);

    rpm = QEI1->SPEED * 10 * 60 / 80;
    if (QEI1->STAT & (1 << 1))
        rpm = -rpm;
}
```

It runs at the end of every 100 ms window. By then the QEI has copied the window's edge count into `SPEED`. The handler clears the interrupt first, then turns edges per window into rpm: × 10 windows a second, × 60 seconds, ÷ 80 edges a turn. The multiplications come before the division so integer division doesn't round the result to 0. `SPEED` has no sign, so `STAT` supplies it.

**Step 2: Turn on the speed measurement**

```c
QEI1->CTL    = (0xF << 16) | (1 << 13) | (1 << 5) | (1 << 3);
QEI1->MAXPOS = 80 - 1;
QEI1->CTL   |= (1 << 0);
QEI1->POS    = 0;

QEI1->LOAD   = SystemCoreClock / 10 - 1;
QEI1->INTEN  = (1 << 1);
NVIC_EnableIRQ(QEI1_IRQn);
```

`CTL` gains `VELEN` (bit 5). `LOAD` sets the window: `SystemCoreClock / 10` clocks, minus one, is 100 ms. Bit 1 of `INTEN` interrupts at the end of each window, and `NVIC_EnableIRQ(QEI1_IRQn)` lets it reach the CPU. The rest of the program is Example 1's.
:::

<Checklist id="examples" title="Examples checklist">

- One click at a time: does `position` change by **4** per click, and `angle` by 18°?
- Does one full turn (20 clicks) bring `position` back to where it started?
- Is the LED green while turning forward, and red after one click back?
- At about one turn per second, does `rpm` read about 60, negative in reverse, and 0 soon after you stop?

</Checklist>

::: details Common problems
| Symptom | Cause and fix |
| --- | --- |
| `position` never changes | `RCGCQEI`, `AFSEL`, or `PCTL` is missing or wrong (6 for QEI), or the wires are on PB5/PB6 instead of **PC5/PC6**. Check `+` is on 3.3V. |
| `position` goes back and forth by one, never further | Only one channel is connected: check the DT wire to **PC6**. |
| Counts **down** when you turn clockwise | A and B are the other way round on your module: swap the CLK and DT wires. |
| Changes by **2** per click | Your encoder has two clicks per pulse: count the counts in one full turn, and use that for `MAXPOS + 1` and in the rpm formula. |
| The debugger can't connect any more | A Port C register was written with `=` and took the JTAG pins. Use **LM Flash Programmer → Other Utilities → Debug Port Unlock** to recover the board, then fix the write. |
| `rpm` stays 0 | `NVIC_EnableIRQ(QEI1_IRQn)` is missing, `VELEN` isn't in the `CTL` write, or the handler isn't named exactly `QEI1_Handler`. |
| Program stops in the handler and never leaves | The interrupt isn't cleared: write `(1 << 1)` to `ISC`. |
:::

## Task

Make the knob a **dimmer** for the blue LED, using the PWM from the [PWM experiment](/extras/pwm):

- Each click changes the brightness by **1%** when the knob turns slower than 120 rpm, and by **5%** when faster. Forward is brighter.
- The brightness stays within **1 to 99%**. Turning past an end leaves it there, and turning back changes it again straight away.
- Pressing the knob switches the light **off**, and the next press back **on** at the brightness it had. While it's off, turning does nothing.
- Each press of the knob counts exactly once.

**Wiring:** as in the examples, plus **`SW` to PC4**. PF2 is the blue LED's PWM output, so the direction LEDs aren't used.

::: details Hints
- The PWM is the [PWM experiment's example](/extras/pwm#example-a-breathing-led-with-gamma-correction) without SysTick: Timer1A on PF2, set with its gamma-corrected `pwm_set(level)`, so 1% steps look even.
- Set `MAXPOS` to `0xFFFFFFFF` so the count never wraps within reach of a hand, and keep the last position you used. Each loop, the change is `(int32_t)(QEI1->POS - last) / 4` clicks: signed, and still right when the count passes 0.
- Use the speed from Example 2 to pick 1% or 5% per click.
- PC4 is a button like SW1 in Experiment 6, on Port C: input, pull-up, falling-edge interrupt, `GPIOC_Handler`, `NVIC_EnableIRQ(GPIOC_IRQn)`. Change only bit 4 of Port C. Debounce as in [Debouncing with SysTick](/notes/debouncing).
- To switch the light off, clear PF2's bit in `AFSEL` and drive it low as a plain output; to switch it on, set `AFSEL` again. The timer keeps running, so the brightness is kept.
:::

<Checklist id="task" title="Task checklist">

- Slowly, one click at a time: does the brightness change by 1% per click, brighter forward?
- Turned fast: does it change in 5% steps?
- At either end, does turning further leave it there, and turning back change it straight away?
- Does a press switch it off, the next one back on at the same brightness, and is turning ignored while it's off?

</Checklist>
