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

## Examples

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, choosing **C**, and make sure its blinking-LED test works. Each example is a new `main.c`. `SystemInit` sets the clock to 50 MHz before `main` runs.
:::

Nothing needs wiring: the LEDs are on the board.

### Example 1: A dimmed LED

Timer1A makes a 1 kHz PWM signal with a 25% duty cycle on PF2, the blue LED. Once it's started, the CPU does nothing: the timer switches the pin by itself.

::: code-group
<<< @/snippets/extras/pwm/ex1.c{c} [main.c]
<<< @/snippets/extras/pwm/ex1_defines.c{c} [main_defines.c]
:::

::: details Code explanation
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
TIMER1->TAMATCHR  = (50000 - 1) - 500 * 25;
TIMER1->CTL      |= (1 << 0);
```

The timer is stopped while it's set up. `CFG = 0x4` splits it into 16-bit halves, and `TAMR = 0x0A` sets `TAAMS` (PWM) and periodic mode. `TAILR = 50000 - 1` makes the period 50,000 counts, 1 ms. 1% of the period is 500 counts, so 25% high puts the match at `49999 - 500 * 25` = 37,499. Setting `TAEN` starts it.
:::

### Example 2: A breathing LED

The same signal, but SysTick changes its duty cycle every 10 ms, one percent at a time: the LED fades in over about a second and out again, forever.

::: code-group
<<< @/snippets/extras/pwm/ex2.c{c} [main.c]
<<< @/snippets/extras/pwm/ex2_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: The brightness and `pwm_set()`**

```c
volatile int32_t level = 25;
volatile int32_t step  = 1;

void pwm_set(int32_t percent)
{
    if (percent < 1)  percent = 1;
    if (percent > 99) percent = 99;
    TIMER1->TAMATCHR = (50000 - 1) - 500 * percent;
}
```

`level` is the brightness in percent and `step` the direction it's moving. Both are `volatile` because the handler changes them, and **signed** because `step` is −1 half the time. `pwm_set()` keeps the percentage between 1 and 99, so the match stays strictly inside the period, and writes the match value from Example 1's formula.

**Step 2: The SysTick handler**

```c
void SysTick_Handler(void)
{
    level += step;
    if (level >= 99) step = -1;
    if (level <= 1)  step = +1;
    pwm_set(level);
}
```

Every 10 ms it moves `level` one percent, turns round at 99 and at 1, and writes the new duty cycle. 98 steps each way is about 2 s per breath. It only changes `TAMATCHR`: the timer keeps running.

**Step 3: `main`**

```c
TIMER1->CTL      &= ~(1 << 0);
TIMER1->CFG       = 0x4;
TIMER1->TAMR      = 0x0A;
TIMER1->TAPR      = 0;
TIMER1->TAILR     = 50000 - 1;
pwm_set(level);
TIMER1->CTL      |= (1 << 0);

SysTick_Config(SystemCoreClock / 100);
```

The setup is Example 1's, with `pwm_set(level)` writing the starting match. `SysTick_Config(SystemCoreClock / 100)` loads 500,000 clocks, so SysTick interrupts every 10 ms and starts the fade.
:::

<Checklist id="examples" title="Examples checklist">

- Example 1: does the blue LED glow steadily, dimmer than full, with no flicker?
- Example 1: with the `25` changed to `5` and then `95`, does the brightness follow?
- Example 2: does the LED fade in and out by itself, about one breath every 2 seconds?
- Can you say why a **bigger** duty cycle needs a **smaller** `TAMATCHR`?

</Checklist>

::: details Common problems
| Symptom | Cause and fix |
| --- | --- |
| LED stays off | `TAEN` was never set, `RCGCTIMER` bit 1 is missing, or `PCTL` holds the wrong value (7 for T1CCP0). Check `TIMER1->CTL` and `GPIOF->PCTL` in the System Viewer. |
| LED fully on whatever the duty cycle | `TAMR` is not `0x0A`, so the timer isn't in PWM mode, or `TAMATCHR` is outside 0 to `TAILR`. |
| Brighter when the duty cycle goes down | `TAPWML` (bit 6 of `CTL`) is set and the output is inverted. Leave it at 0. |
| Program stops in `HardFault_Handler` | A Timer1 register was written before its clock was ready: keep the `PRTIMER` wait. |
| No fade in Example 2 | `SysTick_Config` is missing, or the handler isn't named exactly `SysTick_Handler`. |
:::

## Task

Build an **RGB colour picker** with the two buttons. All three LEDs are driven by PWM, each with its own level, so they mix: red and green make yellow, green and blue make cyan, red and blue make magenta, all three make white.

- **SW1** selects the colour to change: red, green, blue, and round again.
- **SW2** adds 20% to the selected colour: 0, 20, 40, 60, 80, 100, then back to 0.
- The board starts with all three at 0, red selected. Show 0 as 1% (a faint glow) and 100 as 99%, as `pwm_set()` does.
- Every press counts **exactly once**, however fast you press and however long you hold.

You need all three timer outputs: **Timer0B on PF1** (red), **Timer1A on PF2** (blue, as in the examples), and **Timer1B on PF3** (green). The buttons are [Experiment 6](/experiments/exp6-gpio-interrupts)'s (SW2 on PF0 must be unlocked), and their debouncing is in [Debouncing with SysTick](/notes/debouncing), the version for several buttons.

::: details Hints
- Timer0 needs its own clock (bit 0 of `RCGCTIMER`). PF1 and PF3 take 7 in their `PCTL` fields too: PF1's field is bits 7:4, PF3's is bits 15:12.
- Timer B is set up exactly like Timer A with the B registers, and `TBEN` is bit 8 of `CTL`. Stop and start each half with its own bit, so starting Timer1B doesn't touch Timer1A.
- Write one function that turns a percentage into a match value, and use it for all three timers. Keep the three levels in an array, `level[3]`, with `selected` as the index.
- Keep the button handler short: change `level[selected]` or `selected`, write the match register, and leave.
:::

<Checklist id="task" title="Task checklist">

- Does SW1 step the selected colour red, green, blue, one step per press?
- Do six SW2 presses take the selected colour 20, 40, 60, 80, 100, 0, with the LED following?
- Can you make yellow, cyan, magenta and white?
- Ten fast presses and a few long holds: does every press count exactly once?

</Checklist>
