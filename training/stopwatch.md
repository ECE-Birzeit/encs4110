---
title: "Stopwatch with Laps"
short: "Stopwatch"
order: 10
description: "A training assignment: a stopwatch on the I2C LCD with start, stop, lap and reset on two buttons. Timers, an LCD, number formatting and redrawing only what changes."
outline: deep
---

# Stopwatch with Laps

A stopwatch that counts hundredths of a second on the LCD and keeps lap times, all with two buttons.

::: tip What it trains
**Level:** 4 of 4 (after the I2C LCD experiment)

- A precise 10 ms time base ([Experiment 7](/experiments/exp7-timers))
- The I2C LCD, and numbers with leading zeros ([I2C LCD](/extras/i2c-lcd))
- Keeping slow work out of handlers ([Interrupts done right](/notes/interrupts))
:::

![The 16x2 LCD reads RUN 01:23.45 on line 1 and LAP2 00:41.07 on line 2. SW1 starts and stops; SW2 records a lap while running and resets while stopped.](/images/training/stopwatch.svg)

## Task

Wire the LCD as in the [I2C LCD experiment](/extras/i2c-lcd).

- Line 1 shows `RUN` or `STOP` and the time as minutes, seconds and hundredths: `01:23.45`.
- **SW1** starts and stops.
- **SW2** while running records a **lap**: line 2 shows the lap number and that lap's time, while line 1 keeps counting.
- **SW2** while stopped **resets** to 00:00.00 and clears the laps.
- After 10 minutes, it's within a few hundredths of your phone's stopwatch.

## Starter code

A 1 ms SysTick clock, `delay_ms()`, and the I2C LCD are provided: `LCD_Config()`, `lcd_at(row, col)`, `lcd_print()`, `lcd_char()`. The LCD is too slow for a handler, so this one main loop isn't empty: it redraws.

<<< @/snippets/training/stopwatch.c#yours{c}

::: details The whole starter program, with the provided part
<<< @/snippets/training/stopwatch.c#full{c}
:::

## Stretch goals

- **Lap list:** keep the last 10 laps and step through them with SW2 while stopped; a long press resets.
- **Best lap** marked with `*`.
- **Countdown mode:** set a time with the buttons or the [knob](/extras/qei), count down, and flash the backlight at zero.

::: details Hints
- Minutes, seconds and hundredths all come from `cs` with `/` and `%`: `cs / 6000`, `(cs / 100) % 60`, `cs % 100`.
- Two digits with a leading zero: `lcd_char('0' + n / 10); lcd_char('0' + n % 10);`.
- One character over I2C takes about 1.2 ms: redraw only the digits that changed, at most about 20 times a second.
- A lap's time is now minus the time of the previous lap.
:::

<Checklist id="training-stopwatch" title="Checklist">

- Does SW1 start and stop it, with `RUN` and `STOP` on line 1?
- Does SW2 show lap times on line 2 while the time keeps running?
- Does SW2 while stopped reset everything?
- After 10 minutes, is it within a few hundredths of another stopwatch?

</Checklist>
