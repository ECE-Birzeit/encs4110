---
title: "PWM with General-Purpose Timers"
description: "Generate pulse-width modulated signals in hardware with the TM4C123's General-Purpose Timers in PWM mode: set the frequency and duty cycle, route the output to a pin, and dim and fade the LaunchPad LEDs."
outline: deep
lastUpdated: true
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=704"
short: "PWM"
order: 1
manual: "/extras/encs4110_pwm.pdf"
---

# PWM with General-Purpose Timers

This experiment uses the General-Purpose Timer Modules (GPTM) from [Experiment 7](/experiments/exp7-timers) in a new mode: **PWM mode**, where the timer drives a pin high and low by itself, with no interrupt and no CPU time. You will set a PWM signal's frequency and duty cycle from two registers, route the timer's output to an LED pin, and change the duty cycle at run time to fade the LED. The same technique drives servo motors, sets DC motor speed, and dims lights.

::: warning In development
This experiment is new and isn't in the lab manual yet. If something on this page doesn't match what you see on the board, tell your instructor.
:::

## Objectives

- Configure GPTM timer halves in PWM mode and route their outputs to pins with `AFSEL` and `PCTL`.
- Set a PWM signal's frequency and duty cycle with `TnILR` and `TnMATCHR`, using the inverted output.
- Reach a true 0% and 100% by handing the pin between the timer and GPIO.
- Mix colours on the RGB LED with three PWM outputs and a gamma-correction table.

## Background

::: tip What you need for the lab
The short version. The theory (what PWM is, the timer's counter and output, gamma correction and the inverted output) is in the [PWM theory (PDF)](/extras/encs4110_pwm.pdf).

- **PWM** switches a pin on and off at a fixed **frequency**; the **duty cycle** is the fraction of each period it is high. At 1 kHz the eye sees only the average.
- **GPTM PWM mode:** a 16-bit timer half counts down from `TnILR` to 0 and reloads. With **`TnPWML`** set in `CTL` (inverted output), the pin is high from the match down to 0, so `TnMATCHR` **is** the high time in counts. Period: `TnILR + 1` counts.
- **0% and 100%:** set `AFSEL` = 0 and hold the pin with `DATA`. For anything in between, set `AFSEL` = 1 and the timer drives it.
- **Gamma:** the eye isn't linear, so a level from 0 to 100 goes through a table, `gamma_table[level]`, to get the high time.
- **The RGB LED** is three timer outputs: PF1 (red) is T0CCP1, **Timer0B**; PF2 (blue) is T1CCP0, **Timer1A**; PF3 (green) is T1CCP1, **Timer1B**. In `CTL`, Timer A's bits are `TAEN` (0) and `TAPWML` (6); Timer B's are `TBEN` (8) and `TBPWML` (14).
:::

## Example: A breathing LED

The blue LED fades from off to fully on over about a second, back to off over another, and repeats. Timer1A drives PF2 in inverted PWM mode, a gamma table makes the fade look even, and the two ends, 0 and 100, are a true off and a true on.

1. Make a project as in the [Tiva LaunchPad Project](/setup/tiva-project) guide, choosing **C**, and check that its blinking-LED test works. Nothing needs wiring: the LED is on the board.
2. Replace everything in `main.c` with one of the two tabs below. They are the same program: **main.c** writes the register values as numbers, **main_defines.c** gives each one a name.
3. Build (<kbd>F7</kbd>), download (<kbd>F8</kbd>), and press **RESET** on the board.

::: code-group
<<< @/snippets/extras/pwm/ex1.c{c} [main.c]
<<< @/snippets/extras/pwm/ex1_defines.c{c} [main_defines.c]
:::

::: details Code explanation
`SystemInit`, called by the startup file before `main`, sets the clock to 50 MHz; every number below assumes it.

**Step 1: Clocks and the pin**

```c
SYSCTL->RCGCGPIO  |= (1 << 5);
SYSCTL->RCGCTIMER |= (1 << 1);
while ((SYSCTL->PRGPIO  & (1 << 5)) == 0);
while ((SYSCTL->PRTIMER & (1 << 1)) == 0);

GPIOF->PCTL = (GPIOF->PCTL & ~(0xF << 8)) | (0x7 << 8);
GPIOF->DIR |= (1 << 2);
GPIOF->DEN |= (1 << 2);
```

Port F and Timer1 get their clocks, and the `while` loops wait until both are ready. PF2's 4-bit `PCTL` field is bits 11:8, and 7 there picks T1CCP0, Timer1A's output, for whenever `AFSEL` hands the pin over. `DIR` makes PF2 an output for the times it is a plain GPIO. `AFSEL` itself is left to `pwm_set()`.

**Step 2: Timer1A in inverted PWM mode**

```c
TIMER1->CTL  &= ~(1 << 0);
TIMER1->CFG   = 0x4;
TIMER1->TAMR  = 0x0A;
TIMER1->CTL  |= (1 << 6);
TIMER1->TAPR  = 0;
TIMER1->TAILR = 50000 - 1;
pwm_set(0);
TIMER1->CTL  |= (1 << 0);
```

The timer is stopped while it's set up. `CFG = 0x4` splits it into 16-bit halves, and `TAMR = 0x0A` sets PWM, periodic mode. `TAPWML` (bit 6 of `CTL`) inverts the output, so the pin is high from the match down to 0 and `TAMATCHR` **is** the high time. 50,000 counts at 50 MHz is a 1 ms period, 1 kHz, too fast to see flicker. Setting `TAEN` starts it.

**Step 3: `pwm_set()`: a level from 0 to 100**

```c
if (level == 0) {
	GPIOF->DATA  &= ~(1 << 2);
	GPIOF->AFSEL &= ~(1 << 2);
} else if (level >= 100) {
	GPIOF->DATA  |= (1 << 2);
	GPIOF->AFSEL &= ~(1 << 2);
} else {
	TIMER1->TAMATCHR = gamma_table[level];
	GPIOF->AFSEL |= (1 << 2);
}
```

At 0 and 100 the pin is taken from the timer (`AFSEL` = 0) and `DATA` holds it low or high: a true off and a true full on. In between, the gamma table gives the high time, it goes into `TAMATCHR`, and `AFSEL` = 1 gives the pin back to the timer. The table turns equal steps in level into equal steps in the brightness you see; it is `const`, so it sits in flash.

**Step 4: The fade**

```c
for (uint32_t level = 0; level < 100; level++) {
	pwm_set(level);
	delay_ms(10);
}
```

The first loop goes up from 0 to 99 and the second down from 100 to 1, 10 ms per level: about 2 s per breath. `delay_ms()` counts SysTick's 1 ms interrupts in `ms`, which is `volatile` because the handler changes it.
:::

### Change it

| Change | Edit | What you see |
| --- | --- | --- |
| A fixed brightness | Replace the two `for` loops with `pwm_set(50);` | The LED stays at level 50, about half as bright as 100 to the eye |
| No gamma correction | In `pwm_set()`, replace `gamma_table[level]` with `500 * level` | Bright most of the time, then a quick drop into darkness |
| Not inverted | Delete the `TAPWML` line | Bright where it should be dim, with a jump at each end where GPIO takes over |
| Faster breathing | `delay_ms(5)` in both loops | One breath per second |

<Checklist id="examples" title="Example checklist">

- Does the blue LED fade evenly from off to fully on and back, about one breath every 2 seconds?
- At the bottom, is it fully off, with no glow?
- With `500 * level` instead of the table, can you see the fade become uneven?
- Can you say why, with `TAPWML` set, `TAMATCHR` is the high time, and why 0 and 100 use GPIO instead?

</Checklist>

::: details Common problems
| Symptom | Cause and fix |
| --- | --- |
| LED stays off | `AFSEL` isn't set in `pwm_set()`'s last branch, `TAEN` was never set, `RCGCTIMER` bit 1 is missing, or `PCTL` isn't 7. |
| Bright when it should be dim | `TAPWML` (bit 6 of `CTL`) isn't set. |
| Stuck off or on after 0 or 100 | `DIR` bit 2 is missing, or `AFSEL` is never set back to 1. |
| The LED doesn't fade | SysTick isn't running: check `SysTick_Config` and the handler's name, `SysTick_Handler`. |
| Program stops in `HardFault_Handler` | A Timer1 register was written before its clock was ready: keep the `PRTIMER` wait. |
:::

## Task: RGB colour mixer

Drive all three LEDs of the RGB LED with PWM, so they mix into any colour, and show a new colour every second: red, green, blue, yellow, cyan, magenta, white, orange, teal, then off, and repeat.

- Write `pwm_set(color, level)`: the example's `pwm_set()` for any of the three LEDs, with a true off at 0 and a true on at 100.
- Write `color_set(red, green, blue)`, taking 0–255 for each, as a colour picker gives it, and turning each into a level from 0 to 100.
- Orange is (255, 64, 0) and teal is (0, 128, 128). Look at the LED through a sheet of paper so the three colours blend.

You need three timer outputs: **Timer0B on PF1** (red), **Timer1A on PF2** (blue, as in the example) and **Timer1B on PF3** (green).

::: details Hints
- Timer0 needs its own clock: bit 0 of `RCGCTIMER`. Wait for both timers to be ready.
- PF1, PF2 and PF3 have their `PCTL` fields side by side in bits 15:4: `0x777 << 4` puts 7 in all three.
- Timer B is set up like Timer A with the B registers: `TBMR`, `TBPR`, `TBILR`, `TBMATCHR`. In `CTL`, `TBEN` is bit 8 and `TBPWML` bit 14. Stop and start each half with its own bit.
- In `pwm_set()`, a `switch` on the colour can pick the pin and a pointer to its match register, `volatile uint32_t *match = &TIMER1->TBMATCHR;`, so the rest of the function is the same for all three.
- `level = red * 100 / 255` turns 0–255 into 0–100.
- Set every colour to 0 before starting the timers, so no pin is handed over with an unset match value.
:::

<Checklist id="task" title="Task checklist">

- Does the LED step through the ten colours, one a second, then repeat?
- Are red, green and blue clean, with the other two LEDs fully off?
- Do yellow, cyan, magenta and white show as one colour through paper?
- Does off turn all three fully off?

</Checklist>
