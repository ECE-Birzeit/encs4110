---
title: "Stopwatch with Laps"
short: "Stopwatch"
order: 3
description: "A training assignment: a stopwatch on the I2C LCD with start, stop, lap and reset on two buttons. Timers, an LCD, number formatting and redrawing only what changes."
outline: deep
---

# Stopwatch with Laps

A stopwatch that counts to the hundredth of a second, shows the time on the LCD, and keeps lap times, all with two buttons.

::: tip What it trains
**Level:** 3 of 4

- A precise time base with a timer interrupt ([Experiment 7](/experiments/exp7-timers))
- The I2C LCD and printing numbers with leading zeros ([I2C LCD](/extras/i2c-lcd))
- Buttons whose meaning depends on the state, and a long press ([Long presses](/notes/long-press))
- Keeping slow work out of handlers ([Interrupts done right](/notes/interrupts))
:::

## What it does

The LCD shows the time as minutes, seconds and hundredths:

```text
RUN   01:23.45
LAP2  00:41.07
```

- **SW1** starts and stops the stopwatch. Line 1 shows `RUN` or `STOP`.
- **SW2** while running records a **lap**: line 2 shows the lap number and the time of that lap (since the previous lap), while line 1 keeps counting.
- **SW2** while stopped **resets** to 00:00.00 and clears the laps.
- The time must stay exact: after 10 minutes, it's within a few hundredths of your phone's stopwatch.

## Stretch goals

- **Lap list:** keep the last 10 laps; while stopped, SW2 steps through them on line 2 and a long press on SW2 resets.
- **Best lap:** mark the fastest lap with a `*`.
- **Countdown mode:** a long press on SW1 switches to a timer that counts down from a time set with the buttons (or the [knob](/extras/qei)) and flashes the backlight at zero.
- **Send laps to a PC** over [UART](/experiments/exp10-uart), one line per lap.

::: details Hints
- Count hundredths in a `volatile uint32_t` from a timer (or SysTick) interrupt every 10 ms, only while running. Minutes, seconds and hundredths come from it with `/` and `%`: `cs / 6000`, `(cs / 100) % 60`, `cs % 100`.
- Print two digits with a leading zero: `LCD_Data('0' + n / 10); LCD_Data('0' + n % 10);`.
- Never call LCD functions from a handler (they use `delay_ms`). The handler counts; the main loop redraws when the count has changed.
- Redraw only the digits, not the whole screen: one character over I2C is about 1.2 ms, so a full line is about 20 ms. Redraw at most every 50 ms; the eye can't follow hundredths anyway.
- A lap is `now - last_lap`, then `last_lap = now`.
:::

<Checklist id="training-stopwatch" title="Checklist">

- Does SW1 start and stop it, with `RUN` and `STOP` on line 1?
- Does SW2 show lap times on line 2 while the time keeps running?
- Does SW2 while stopped reset everything to 00:00.00?
- After 10 minutes, is it within a few hundredths of another stopwatch?

</Checklist>
