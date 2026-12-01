---
title: "Stopwatch with Laps"
short: "Stopwatch"
order: 7
description: "A training assignment: a stopwatch on the I2C LCD with start, stop, lap and reset on two buttons. Timers, an LCD, number formatting and redrawing only what changes."
outline: deep
---

# Stopwatch with Laps

A stopwatch that counts to the hundredth of a second, shows the time on the LCD, and keeps lap times, all with two buttons.

::: tip What it trains
**Level:** 3 of 4 (after the I2C LCD experiment)

- A precise time base ([Experiment 7](/experiments/exp7-timers))
- The I2C LCD and printing numbers with leading zeros ([I2C LCD](/extras/i2c-lcd))
- Keeping slow work out of handlers ([Interrupts done right](/notes/interrupts))
:::

## What it does

Wire the LCD as in the [I2C LCD experiment](/extras/i2c-lcd). It shows minutes, seconds and hundredths:

```text
RUN   01:23.45
LAP2  00:41.07
```

- **SW1** starts and stops. Line 1 shows `RUN` or `STOP`.
- **SW2** while running records a **lap**: line 2 shows the lap number and that lap's time, while line 1 keeps counting.
- **SW2** while stopped **resets** to 00:00.00 and clears the laps.
- After 10 minutes, it's within a few hundredths of your phone's stopwatch.

## Starter code

Start from this program. It compiles and runs, but does nothing yet. The provided part sets up the board: the LEDs and `set_leds()`, the two buttons, already debounced, calling **`on_press(button)`** once per press (0 is SW1, 1 is SW2), and **`ms`**, a millisecond clock. It also has the I2C LCD ready: `lcd_init()`, `lcd_at(row, col)`, `lcd_print()`, `lcd_char()`, and `delay_ms()`. Everything under **Yours** is up to you: the comments say what each part is for, not how to write it. Add variables, states and functions as you need them.

<<< @/snippets/training/stopwatch.c#yours{c}

::: details The whole starter program
<<< @/snippets/training/stopwatch.c#full{c}
:::

## Stretch goals

- **Lap list:** keep the last 10 laps and step through them with SW2 while stopped; a long press resets.
- **Best lap** marked with `*`.
- **Countdown mode:** set a time with the buttons or the [knob](/extras/qei), count down, flash the backlight at zero.
- **Send laps to the PC** over [UART](/experiments/exp10-uart).

::: details Hints
- Minutes, seconds and hundredths all come from `cs` with `/` and `%`.
- Two digits with a leading zero: `lcd_char('0' + n / 10); lcd_char('0' + n % 10);`.
- One character over I2C takes about 1.2 ms: redraw only the digits, and no more than about 20 times a second.
- A lap's time is now minus the time of the previous lap.
:::

<Checklist id="training-stopwatch" title="Checklist">

- Does SW1 start and stop it, with `RUN` and `STOP` on line 1?
- Does SW2 show lap times on line 2 while the time keeps running?
- Does SW2 while stopped reset everything?
- After 10 minutes, is it within a few hundredths of another stopwatch?

</Checklist>
