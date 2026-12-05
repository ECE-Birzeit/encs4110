---
title: "Electronic Dice"
short: "Electronic dice"
group: "Level 2"
order: 4
description: "A training assignment: a dice on the LaunchPad. SW1 rolls it: the RGB LED changes colour faster than you can follow and slows down to a stop, then four LEDs show the number, 1 to 6, in binary."
outline: deep
---

# Electronic Dice

A dice you roll with a button. While it rolls, the RGB LED flickers through its colours and slows down, the way a real dice tumbles and settles. When it stops, four LEDs show the number it landed on.

::: tip What it trains
**Level:** 2 of 3 (after Experiment 7)

- A **one-shot** timer, reloaded with a longer period each time it runs out ([Experiment 7](/experiments/exp7-timers))
- A random number from the moment of a button press
- Binary output on external LEDs
:::

![Four LEDs on PD0 to PD3: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.](/images/training/four-leds.svg)

![Top: a roll. SW1 starts it; the RGB LED changes colour, red, green, blue, again and again; the first colour lasts 70 ms and each one lasts 15% longer than the one before, so the changes slow down; after 12 colours, about 2 s, it stops. Bottom: the result, 1 to 6, in binary on the four LEDs: 1 is 0001 up to 6 is 0110.](/images/training/dice.svg)

## Task

Connect four LEDs to PD0–PD3 (or PC4–PC7).

**Idle.** The RGB LED is off, and the four LEDs show the last result (all off before the first roll).

**SW1 rolls the dice:**

1. The four LEDs go off, and the RGB LED starts changing colour: red, green, blue, red, green, blue, ...
2. The first colour stays on for **70 ms**. Every colour after that stays on **15% longer** than the one before it: 70 ms, 80 ms, 93 ms, ... So the changes start fast and slow down, like a dice settling.
3. After **12** colours (about 2 seconds in all; the last one is on for about 326 ms), the roll stops.

**The result.** The RGB LED goes off, and the four LEDs show the number, **1 to 6**, in binary: 1 is 0001, 6 is 0110 (see the second figure). It stays until the next roll.

**Rules:**

- The number must be random: different rolls give different numbers, and every number from 1 to 6 can come up.
- A press of SW1 during a roll is ignored.
- The colour changes are timed by a timer interrupt, not delay loops. SW1 is interrupt-driven and debounced.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add variables, states and functions as you need them.

<<< @/snippets/training/dice.c{c}

## Stretch goals

- **Is it fair?** Roll 600 times automatically and count each result in an array. Is each close to 100?
- **Two dice:** SW2 rolls a second dice; the LEDs show the total, 2 to 12.
- **Show the face:** instead of binary, blink the green LED once per point, slowly enough to count.

::: details Hints
- **The random number.** A person can't press the button at the same microsecond twice. Keep a timer running freely (or read SysTick's `VAL`), and at the press take its value modulo 6, plus 1. Pick the number at the press: the animation is only for show.
- **The slowing down.** In **one-shot** mode, Timer0A runs out once and stops. Its handler does one step: the next colour, a period 15% longer (`period = period * 115 / 100`), the timer started again, and the step counted. At step 12 it shows the result instead of restarting.
- **Clock cycles.** The timer counts at 50 MHz, so 70 ms is 3,500,000 cycles; the load value is the number of cycles minus 1.
:::

<Checklist id="training-dice" title="Checklist">

- Does SW1 start the RGB LED changing colour, fast at first and slowing down for about 2 s?
- When it stops, does the RGB LED go off and the result show in binary, 1 to 6?
- Over ten rolls, do you see several different results?
- Is SW1 ignored during a roll, and does each press roll exactly once?

</Checklist>
