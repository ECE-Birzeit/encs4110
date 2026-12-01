---
title: "Electronic Dice"
short: "Electronic dice"
order: 4
description: "A training assignment: roll a dice with a button. The RGB LED spins and slows down, then the result appears in binary on four LEDs. One-shot timers and randomness."
outline: deep
---

# Electronic Dice

Press a button and the RGB LED spins through its colours, slowing down like a rolling dice. When it stops, the four LEDs show the number it landed on.

::: tip What it trains
**Level:** 2 of 4 (after Experiment 7)

- A **one-shot** timer, reloaded with a new period every time ([Experiment 7](/experiments/exp7-timers))
- A random number without a random-number generator
:::

![Four LEDs on PD0 to PD3: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.](/images/training/four-leds.svg)

![A roll: after SW1, the RGB LED steps through red, green and blue, each step longer than the last, for about two seconds. Then the four LEDs show the result in binary: 0101 is 5.](/images/training/dice.svg)

## Task

Connect four LEDs to PD0–PD3 (or PC4–PC7).

- **SW1** rolls: the onboard RGB LED steps red, green, blue, red, ..., each step a little longer than the last, for about 2 seconds.
- When it stops, the RGB LED goes off and the four LEDs show the result, **1 to 6**, in binary.
- A press of SW1 while the dice is rolling is ignored.
- The steps are timed by a timer interrupt, not delay loops. The button is interrupt-driven and debounced.

## Starter code

The structure of the past final exams: one function per job, empty for you to fill in. All the work happens in the handlers; the main loop stays empty.

<<< @/snippets/training/dice.c#yours{c}

## Stretch goals

- **Fair?** Roll 600 times automatically and count each result in an array. Is each close to 100?
- **Two dice:** SW2 rolls a second dice; the LEDs show the total, 2 to 12.
- **Show the face:** blink the result instead, 1 to 6 slow blinks of the green LED.

::: details Hints
- A person can't press the button at the same microsecond twice. Read a free-running timer, or SysTick's `VAL`, at the press, and take it modulo 6, plus 1.
- One-shot mode stops by itself at the time-out. In its handler, load a longer period, start it again, and count the steps; after the last step, show the result instead.
- Each step 15% longer than the last, starting at 70 ms, is about 2 s in 12 steps.
:::

<Checklist id="training-dice" title="Checklist">

- Does SW1 spin the RGB LED, slowing down for about 2 s?
- Does the result show in binary, 1 to 6, different over several rolls?
- Is SW1 ignored mid-roll, and does each press roll exactly once?

</Checklist>
