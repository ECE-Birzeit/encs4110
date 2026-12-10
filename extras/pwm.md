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

- Explain what frequency and duty cycle mean for a PWM signal, and why PWM can control brightness or speed.
- Configure a GPTM timer half (Timer A or Timer B) in PWM mode and route its output to a pin with `AFSEL` and `PCTL`.
- Calculate `TAILR` and `TAMATCHR` for a given frequency and duty cycle.
- Use the prescaler as a timer extension (`TAPR` and `TAPMR`) to reach long PWM periods, such as the 20 ms of a servo signal.
- Change the duty cycle at run time, from a SysTick interrupt and from button presses.
- Drive several PWM outputs at once, including both halves of one timer, to mix colours on the RGB LED.
- Make a fade look even to the eye with a gamma-correction lookup table.
- Find a peripheral's pins, setup steps and register bits in the datasheet.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in the [PWM theory (PDF)](/extras/encs4110_pwm.pdf).

- **PWM** switches a pin on and off fast, at a fixed **frequency**; the **duty cycle** is the fraction of each period the pin is high. At 1 kHz the eye sees only the average: 25% duty looks like a quarter of full brightness.
- **GPTM PWM mode:** a 16-bit timer half counts down from `TAILR` to 0 and reloads. The pin goes **high** at the reload and **low** when the count reaches `TAMATCHR`. So the period is `TAILR + 1` counts, and

$$
\text{TAMATCHR} = \text{TAILR} - \frac{\text{TAILR} + 1}{100} \times \text{duty}\%
$$

  A **bigger** duty cycle needs a **smaller** match value.
- **Setup, in order:** clocks (`RCGCGPIO`, `RCGCTIMER`); the pin: `AFSEL` = 1, its `PCTL` field = 7 (timer), `DEN` = 1; then the timer: `CTL` TAEN = 0, `CFG = 0x4` (16-bit), `TAMR = 0x0A` (PWM, periodic), `TAPR = 0`, `TAILR`, `TAMATCHR`, `CTL` TAEN = 1.
- **Changing the duty cycle** at run time is one write to `TAMATCHR`; it takes effect from the next period. No interrupt is needed: the timer drives the pin by itself.
- **The LaunchPad LEDs** are timer outputs: PF1 (red) is T0CCP1, Timer0B; PF2 (blue) is T1CCP0, Timer1A; PF3 (green) is T1CCP1, Timer1B. Timer B has its own `TBMR`, `TBPR`, `TBILR`, `TBMATCHR`, and its enable bit is `TBEN`, bit 8 of `CTL`.
:::

### Finding PWM mode in the datasheet

Every register value on this page comes from the [TM4C123GH6PM datasheet](/datasheets/tm4c123gh6pm.pdf#page=704){target="_blank"}. It is 1,400 pages long, but you only ever need a few of them for one feature, and they are always in the same places. This is how to find them for PWM. The same route works for the ADC, UART or any other peripheral. The page numbers printed in the datasheet match the PDF's own, so the links below open the right page.

1. **Find the chapter.** Open the PDF's bookmarks or the table of contents. Timers are chapter 11, *General-Purpose Timers*, which starts on [page 704](/datasheets/tm4c123gh6pm.pdf#page=704){target="_blank"}. Skim its first pages: the block diagram, and [Table 11-1, Available CCP Pins](/datasheets/tm4c123gh6pm.pdf#page=706){target="_blank"}, which says that Timer A drives the even CCP pin and Timer B the odd one, so Timer1A's output is **T1CCP0**.
2. **Find which pin, and the PCTL value.** [Table 11-2, General-Purpose Timers Signals](/datasheets/tm4c123gh6pm.pdf#page=707){target="_blank"} gives `T1CCP0` as pin 30, **PF2 (7)**: the pin, and in brackets the number to put in its `PCTL` field. The GPIO chapter's [Table 10-2, GPIO Pins and Alternate Functions](/datasheets/tm4c123gh6pm.pdf#page=651){target="_blank"} gives the same answer from the other side: find the PF2 row, and `T1CCP0` is in column 7.
3. **Read how the mode works.** In the *Functional Description*, section 11.3.2.5 [PWM Mode](/datasheets/tm4c123gh6pm.pdf#page=716){target="_blank"} explains the counter and the output in words, and [Figure 11-5](/datasheets/tm4c123gh6pm.pdf#page=717){target="_blank"} draws them: the output goes high at the reload and low at the match, and `TnPWML` inverts it. This is where the formula for `TAMATCHR` above comes from.
4. **Follow the recipe.** Section 11.4.5, in *Initialization and Configuration* on [pages 724–725](/datasheets/tm4c123gh6pm.pdf#page=724){target="_blank"}, lists the setup steps in order. This list is the most useful part of any chapter: each step names the register and the bits. The example below follows it line by line:

   | Datasheet step (11.4.5) | The example |
   | --- | --- |
   | 1. Disable the timer (`TnEN` = 0) | `TIMER1->CTL &= ~(1 << 0);` |
   | 2. Write `GPTMCFG` = 0x4 | `TIMER1->CFG = 0x4;` |
   | 3. In `GPTMTnMR`: `TnAMS` = 1, `TnCMR` = 0, `TnMR` = 0x2 | `TIMER1->TAMR = 0x0A;` |
   | 4. Choose the output level in `TnPWML` | Left at 0: not inverted |
   | 5. Write the prescaler `GPTMTnPR` | `TIMER1->TAPR = 0;` |
   | 6. PWM interrupts, if used | Not used |
   | 7. Load `GPTMTnILR` | `TIMER1->TAILR = 50000 - 1;` |
   | 8. Load `GPTMTnMATCHR` | `pwm_set(level);` |
   | 9. Enable the timer (`TnEN` = 1) | `TIMER1->CTL \|= (1 << 0);` |

5. **Turn bit names into numbers.** The recipe says "`TnAMS` = 1", not where `TnAMS` is. [Table 11-12, Timers Register Map](/datasheets/tm4c123gh6pm.pdf#page=726){target="_blank"} lists every register with its offset, reset value and the page that describes it. On the [GPTMTAMR](/datasheets/tm4c123gh6pm.pdf#page=729){target="_blank"} page the bit-field table shows `TAAMS` is bit 3, `TACMR` bit 2 and `TAMR` bits 1:0, so `TAAMS` = 1 with `TAMR` = 2 is `0b1010` = `0x0A`. Read [GPTMCTL](/datasheets/tm4c123gh6pm.pdf#page=737){target="_blank"}, [GPTMTAILR](/datasheets/tm4c123gh6pm.pdf#page=756){target="_blank"} and [GPTMTAMATCHR](/datasheets/tm4c123gh6pm.pdf#page=758){target="_blank"} the same way.
6. **Look outside the chapter for clocks and pins.** The timer chapter assumes the module has a clock and the pin is routed to it. The clock bit is in the *System Control* chapter: [RCGCTIMER](/datasheets/tm4c123gh6pm.pdf#page=338){target="_blank"}, bit 1 for Timer1. The pin's registers are in the GPIO chapter: `GPIOAFSEL`, and [GPIOPCTL](/datasheets/tm4c123gh6pm.pdf#page=688){target="_blank"} with its 4-bit field per pin.

::: tip Search for the register's full name
<kbd>Ctrl</kbd>+<kbd>F</kbd> for `GPTMTAMR` jumps between every place the register is mentioned: the register map, its description page, and the steps that use it. In code the CMSIS header drops the `GPTM` prefix, so `GPTMTAMR` is `TIMER1->TAMR`.
:::

## Example: A breathing LED with gamma correction

The blue LED fades in over about a second and out again, forever, like a sleeping laptop's light. Timer1A makes the PWM signal on PF2 by itself, and SysTick changes its duty cycle every 10 ms. The duty cycle comes from a **gamma table**, so the fade looks even to your eye.

### Why the duty cycle needs gamma correction

The obvious way to fade an LED is to raise the duty cycle in equal steps: 1%, 2%, 3% … 99%. It doesn't look even. The LED seems bright for most of the fade, and then drops into darkness quickly at the bottom.

The timer is doing what it was told; the problem is your eye. The eye is far more sensitive to changes in dim light than in bright light, which is why one candle is obvious in a dark room and invisible in daylight. Roughly, the brightness you **see** is the light power raised to $1/2.2$. So 22% duty already looks half as bright as full, and the step from 1% to 2% looks bigger than the step from 90% to 99%.

**Gamma correction** bends the curve the other way. Choose the brightness you want the eye to see, as a **level** from 0 to 100, and write this duty cycle:

$$
\text{duty} = \left(\frac{\text{level}}{100}\right)^{\gamma}, \qquad \gamma \approx 2.2
$$

![Duty cycle against brightness level: a straight line for equal duty steps, and the gamma curve, where level 50 needs only 22% duty](/images/extras/pwm/gamma-curve.svg)

Low levels get tiny duty cycles, and the fade spends equal time at every brightness the eye can tell apart. Screens and cameras use the same γ, for the same reason.

Working out a power at run time is slow, needs the floating-point library, and gives the same 101 answers every time. So the answers are worked out once, on a PC, and stored in a `const` array in flash: a **lookup table**. Entry `i` is the high time for level `i`, in counts of the 50,000-count period. This Python line prints it:

```python
print([round(50000 * (i / 100) ** 2.2) for i in range(101)])
```

### Run it

1. Make a project as in the [Tiva LaunchPad Project](/setup/tiva-project) guide, choosing **C**, and check that its blinking-LED test works. Nothing needs wiring: the blue LED is on the board.
2. Replace everything in `main.c` with one of the two tabs below. They are the same program: **main.c** writes the register values as numbers, **main_defines.c** gives each one a name. Pick whichever you find easier to read.
3. Build (<kbd>F7</kbd>), download (<kbd>F8</kbd>), and press **RESET** on the board.
4. The blue LED starts dark, fades up to full over about a second, fades back down over another second, and repeats.

::: code-group
<<< @/snippets/extras/pwm/ex1.c{c} [main.c]
<<< @/snippets/extras/pwm/ex1_defines.c{c} [main_defines.c]
:::

`SystemInit`, called by the startup file before `main`, sets the clock to 50 MHz. All the numbers below assume that.

### How the program works

`main` sets up the hardware once (steps 1–3), and from then on the timer and SysTick do everything: the `while (1)` loop is empty.

**Step 1: Clocks**

```c
SYSCTL->RCGCGPIO  |= (1 << 5);
SYSCTL->RCGCTIMER |= (1 << 1);
while ((SYSCTL->PRGPIO  & (1 << 5)) == 0);
while ((SYSCTL->PRTIMER & (1 << 1)) == 0);
```

Port F (bit 5 of `RCGCGPIO`) and Timer1 (bit 1 of `RCGCTIMER`) each need their clock, and the two `while` loops wait until both are ready.

**Step 2: Hand PF2 to Timer1A**

```c
GPIOF->AFSEL |= (1 << 2);
GPIOF->PCTL   = (GPIOF->PCTL & ~(0xF << 8)) | (0x7 << 8);
GPIOF->DEN   |= (1 << 2);
```

`AFSEL` disconnects PF2 from `GPIOF->DATA`: a peripheral will drive it. `PCTL` picks which one: each pin has a 4-bit field, PF2's is bits 11:8, and 7 there means T1CCP0, Timer1A's output. `& ~(0xF << 8)` clears only PF2's field, so the other pins keep theirs.

**Step 3: Start Timer1A in PWM mode**

```c
TIMER1->CTL      &= ~(1 << 0);
TIMER1->CFG       = 0x4;
TIMER1->TAMR      = 0x0A;
TIMER1->TAPR      = 0;
TIMER1->TAILR     = 50000 - 1;
pwm_set(level);
TIMER1->CTL      |= (1 << 0);
```

The timer is stopped while it's set up. `CFG = 0x4` splits it into 16-bit halves, and `TAMR = 0x0A` sets `TAAMS` (PWM) and periodic mode. `TAILR = 50000 - 1` makes the period 50,000 counts: 1 ms, so 1 kHz, far too fast for the eye to see flicker. `pwm_set(level)` writes the starting match value, and setting `TAEN` starts the timer. From here on the pin switches by itself.

**Step 4: The gamma table and `pwm_set()`**

```c
const uint16_t gamma_table[101] = {
	    0,     2,     9,    22,    42,    69,   103,   144,   193,   250,
	...
	39656, 40631, 41620, 42622, 43637, 44664, 45705, 46759, 47826, 48907,
	50000
};

void pwm_set(int32_t percent)
{
	if (percent < 1)  percent = 1;
	if (percent > 99) percent = 99;
	TIMER1->TAMATCHR = (50000 - 1) - gamma_table[percent];
}
```

`pwm_set()` takes the brightness level the eye should see, from 1 to 99. It looks up the high time in the table, and turns it into a match value: the pin is high from the reload until the count reaches `TAMATCHR`, so `TAMATCHR = TAILR − high time`. Keeping the level between 1 and 99 keeps the index inside the table and the match strictly inside the period.

`const` puts the table in flash, so it uses no RAM, and `uint16_t` is enough because the biggest entry, 50,000, fits in 16 bits. Level 1 is only 2 counts high, 0.004% duty, and still glows faintly in a dark room.

**Step 5: SysTick moves the level**

```c
SysTick_Config(SystemCoreClock / 100);
```

```c
void SysTick_Handler(void)
{
	level += step;
	if (level >= 99) step = -1;
	if (level <= 1)  step = +1;
	pwm_set(level);
}
```

`SysTick_Config(SystemCoreClock / 100)` loads 500,000 clocks, so `SysTick_Handler` runs every 10 ms. Each time, it moves `level` one step, turns round at 99 and at 1, and writes the new duty cycle. 98 steps each way at 10 ms is about 2 s per breath. It only changes `TAMATCHR`; the new value takes effect from the next period, and the timer never stops. `level` and `step` are `volatile` because the handler changes them, and **signed** because `step` is −1 half the time.

### Change it

Each of these is a one-line change. Try them, and check that you can predict the result before you download.

| Change | Edit | What you see |
| --- | --- | --- |
| No gamma correction | In `pwm_set()`, replace `gamma_table[percent]` with `500 * percent` | Equal duty steps: bright most of the time, a quick dip at the bottom |
| A fixed brightness | Delete the `SysTick_Config` line, and set `level` to `10`, `50` or `90` | The LED stays at that level. 50 should look about half as bright as 99 |
| Faster breathing | `SysTick_Config(SystemCoreClock / 200)` | One breath per second |
| A different γ | Change `2.2` in the Python line, paste the new table in | Smaller γ: the fade lingers less at the dark end. γ = 1 is the same as no correction |

### What the datasheet tells you here

Gamma correction is not a hardware feature, so the datasheet has no section on it. What it does tell you is whether your PWM can do it. The dark end of the curve needs very small, very fine duty steps: level 1 is 2 counts, level 2 is 9. With a 16-bit timer half at 1 kHz there are 50,000 counts per period, which is plenty. An 8-bit PWM, with 256 steps per period, would round levels 1–5 to the same one or two steps, and the bottom of the fade would jump instead of glide. So before you write the table, check how many steps you have: the timer's width, from `GPTMCFG` in [the register map](/datasheets/tm4c123gh6pm.pdf#page=726){target="_blank"}, and the period you chose in `TAILR`.

<Checklist id="examples" title="Example checklist">

- Does the blue LED fade in and out by itself, about one breath every 2 seconds, with no flicker?
- With `gamma_table[percent]` replaced by `500 * percent`, can you see the fade become uneven?
- With the fade stopped at level 50, does the LED look about half as bright as at 99?
- Can you say why a **bigger** duty cycle needs a **smaller** `TAMATCHR`?

</Checklist>

::: details Common problems
| Symptom | Cause and fix |
| --- | --- |
| LED stays off | `TAEN` was never set, `RCGCTIMER` bit 1 is missing, or `PCTL` holds the wrong value (7 for T1CCP0). Check `TIMER1->CTL` and `GPIOF->PCTL` in the System Viewer. |
| LED fully on whatever the level | `TAMR` is not `0x0A`, so the timer isn't in PWM mode, or `TAMATCHR` is outside 0 to `TAILR`. |
| Dark at level 99 and bright at level 1 | `TAPWML` (bit 6 of `CTL`) is set and the output is inverted. Leave it at 0. |
| Program stops in `HardFault_Handler` | A Timer1 register was written before its clock was ready: keep the `PRTIMER` wait. |
| The LED glows but doesn't fade | `SysTick_Config` is missing, or the handler isn't named exactly `SysTick_Handler`. |
:::

## Task

Build an **RGB colour picker** with the two buttons. All three LEDs are driven by PWM, each with its own level, so they mix: red and green make yellow, green and blue make cyan, red and blue make magenta, all three make white.

- **SW1** selects the colour to change: red, green, blue, and round again.
- **SW2** adds 20% to the selected colour: 0, 20, 40, 60, 80, 100, then back to 0.
- The board starts with all three at 0, red selected. Show 0 as level 1 (a faint glow) and 100 as level 99, as `pwm_set()` does, using the example's gamma table so the 20% steps look even.
- Every press counts **exactly once**, however fast you press and however long you hold.

You need all three timer outputs: **Timer0B on PF1** (red), **Timer1A on PF2** (blue, as in the example), and **Timer1B on PF3** (green). The buttons are [Experiment 6](/experiments/exp6-gpio-interrupts)'s (SW2 on PF0 must be unlocked), and their debouncing is in [Debouncing with SysTick](/notes/debouncing), the version for several buttons.

::: details Hints
- Timer0 needs its own clock (bit 0 of `RCGCTIMER`). PF1 and PF3 take 7 in their `PCTL` fields too: PF1's field is bits 7:4, PF3's is bits 15:12.
- Timer B is set up exactly like Timer A with the B registers, and `TBEN` is bit 8 of `CTL`. Stop and start each half with its own bit, so starting Timer1B doesn't touch Timer1A.
- Write one function that turns a level into a match value through the gamma table, and use it for all three timers. Keep the three levels in an array, `level[3]`, with `selected` as the index.
- Keep the button handler short: change `level[selected]` or `selected`, write the match register, and leave.
:::

<Checklist id="task" title="Task checklist">

- Does SW1 step the selected colour red, green, blue, one step per press?
- Do six SW2 presses take the selected colour 20, 40, 60, 80, 100, 0, with the LED following?
- Can you make yellow, cyan, magenta and white?
- Ten fast presses and a few long holds: does every press count exactly once?

</Checklist>
