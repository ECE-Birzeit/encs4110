---
title: "ADC Light Scanner"
short: "ADC light scanner"
group: "Level 3"
order: 7
description: "A training assignment: a light that runs back and forth on four LEDs, with its speed set by a potentiometer and patterns on a button. Timers, the ADC, and a noise margin."
outline: deep
---

# ADC Light Scanner

One light runs back and forth along four LEDs, like the scanner on an old sci-fi car. A knob sets the speed, one button changes the pattern, the other pauses it.

::: tip What it trains
**Level:** 3 of 3 (after Experiment 9)

- A periodic timer whose period changes at run time ([Experiment 7](/experiments/exp7-timers))
- The ADC controlling time, with a noise margin, as in the mock final ([Experiment 9](/experiments/exp9-adc))
- Buttons, debounced
:::

![Four LEDs on PD0 to PD3: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.](/images/training/four-leds.svg)

![Left: the bounce pattern, one LED lit, moving 1000, 0100, 0010, 0001, then back 0010, 0100, and again. Right: steps per second against the knob, from 2 at a reading of 0 to 20 at 4095, a straight line.](/images/training/scanner.svg)

## Task

Connect four LEDs to PD0–PD3 (or PC4–PC7) and a potentiometer to PE3.

- **Bounce:** exactly one LED is lit, moving one step per timer time-out, back and forth.
- The **speed** follows the knob: 2 steps a second at one end, 20 at the other, in a straight line between.
- **SW1** switches pattern: bounce, then **fill** (0001, 0011, 0111, 1111, 0000, ...), then **binary** (counting 0x0 to 0xF), and back to bounce.
- **SW2** pauses, leaving the LEDs as they are; pressing it again resumes from the same step.
- The ADC is continuous and interrupt-driven; the buttons are interrupt-driven and debounced.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add variables, states and functions as you need them.

<<< @/snippets/training/scanner.c{c}

## Stretch goals

- **Speed on the RGB LED:** blue when slow, green in the middle, red when fast.
- **Tail:** in bounce mode, the LED just left stays on at half brightness for one step (switch it on and off fast).
- **Reverse:** a long press on SW2 reverses the direction of the fill and binary patterns.

::: details Hints
- Steps per second: `2 + reading * 18 / 4095`. The timer's load value is `50000000 / steps - 1`.
- The ADC interrupts thousands of times a second. Writing `TAILR` every time keeps restarting the count, and the timer never times out. Work out the new load value, and only write it if it differs from the current one by more than a margin (2% is plenty).
- Keep the pattern and the step number separately, so pausing and switching patterns don't lose the position.
:::

<Checklist id="training-scanner" title="Checklist">

- Does one LED run back and forth, faster as you turn the knob up?
- Does the speed change smoothly, with no stalls while you turn?
- Does SW1 cycle bounce, fill, binary, and back?
- Does SW2 pause and resume from the same step?

</Checklist>
