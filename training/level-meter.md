---
title: "ADC Level Meter"
short: "ADC level meter"
group: "Level 2"
order: 6
description: "A training assignment: a bar graph on four LEDs that follows a potentiometer, with a warning colour and a peak-hold LED. The ADC, scaling, and a timer."
outline: deep
---

# ADC Level Meter

Like the level meter on an amplifier: the more you turn the knob, the more LEDs light, the warning colour changes, and the highest level stays visible for a moment.

::: tip What it trains
**Level:** 2 of 3 (after Experiment 9)

- The ADC in continuous mode, interrupt-driven ([Experiment 9](/experiments/exp9-adc))
- A timer to hold a value for a while ([Experiment 7](/experiments/exp7-timers))
:::

![Four LEDs on PD0 to PD3: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.](/images/training/four-leds.svg)

![The level meter: the ADC reading picks how many of the four LEDs are lit, from none below 820 to all four from 3277, and the RGB LED is green for zero to two LEDs, yellow for three, red for four.](/images/training/level-meter.svg)

## Task

Connect four LEDs to PD0–PD3 (or PC4–PC7) and a potentiometer to PE3.

- The ADC samples continuously and interrupts with each reading.
- The reading lights **0 to 4 LEDs** as a bar from PD0 up: `level = reading * 5 / 4096`.
- The onboard RGB LED shows the zone: **green** for 0 to 2 LEDs, **yellow** for 3, **red** for 4.
- **Peak hold:** when the level drops, the highest LED it reached stays lit for **1 second**, then goes out.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add variables, states and functions as you need them.

<<< @/snippets/training/level-meter.c{c}

## Stretch goals

- **Falling peak:** after the hold, the peak LED steps down one LED every 200 ms instead of going out at once.
- **Clip warning:** if the level stays at 4 for more than 2 s, the RGB LED blinks red.
- **Eight levels:** use eight LEDs (PD0–PD3 and PC4–PC7), and only change bits 4–7 of Port C.

::: details Hints
- A bar of `n` LEDs is `(1 << n) - 1`: 0 → 0000, 1 → 0001, 2 → 0011, 3 → 0111, 4 → 1111.
- The peak: when `level` goes above `peak`, set `peak` and restart a 1 s one-shot timer. When the timer runs out, set `peak = level`.
- Show the bar and the peak LED together: `bar | (peak ? 1 << (peak - 1) : 0)`.
:::

<Checklist id="training-level-meter" title="Checklist">

- Does the bar follow the knob, 0 to 4 LEDs?
- Is the RGB LED green, yellow and red in the right zones?
- Turned down quickly, does the top LED stay lit for about 1 s?

</Checklist>
