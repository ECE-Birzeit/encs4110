---
title: "ADC Colour Picker"
short: "ADC colour picker"
group: "Level 2"
order: 3
description: "A training assignment: a potentiometer picks the colour of the RGB LED from eight, with the ADC sampling continuously and interrupting. ADC setup, scaling and lookup."
outline: deep
---

# ADC Colour Picker

Turn the knob and the RGB LED steps through eight colours, off to white.

::: tip What it trains
**Level:** 2 of 4 (after Experiment 9)

- The ADC in continuous mode, interrupt-driven ([Experiment 9](/experiments/exp9-adc))
- Scaling a 12-bit reading into ranges, and a lookup table
:::

![The potentiometer on the LaunchPad: one outer pin to 3.3 V, the middle pin (wiper) to PE3, which is AIN0, and the other outer pin to GND.](/images/exp9/pot-wiring.svg)

![The potentiometer reading, 0 to 4095, split into eight equal ranges of 512: off, red, yellow, green, cyan, blue, magenta, white.](/images/training/colour-picker.svg)

## Task

Connect a potentiometer to PE3 (AIN0), as in [Experiment 9](/experiments/exp9-adc).

- The ADC samples **continuously**, and its conversion-complete **interrupt** delivers each reading: no polling loop.
- The reading, 0 to 4095, is split into **eight equal ranges**. Each range lights one colour on the onboard RGB LED, in this order: off, red, yellow, green, cyan, blue, magenta, white.
- The colour follows the knob without flickering between two colours at a range boundary.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add variables, states and functions as you need them.

<<< @/snippets/training/colour-picker.c{c}

## Stretch goals

- **Lock:** SW1 freezes the colour; the next press follows the knob again.
- **Smooth colours:** drive the three LEDs with [PWM](/extras/pwm) and fade continuously through the colour wheel instead of eight steps.
- **Two knobs:** a second potentiometer on PE2 (AIN1) sets the brightness. Sample both channels with one sequencer.

::: details Hints
- `reading / 512` gives the range, 0 to 7. A table of eight LED patterns turns it into a colour: `const uint8_t colours[8] = { 0, (1 << 1), ... };`.
- Write only the three LED bits of Port F: `GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colours[r];`.
- Flicker at a boundary comes from noise: the reading jumps between 511 and 512. Change colour only when the reading has moved a few counts into the new range (hysteresis).
:::

<Checklist id="training-colour-picker" title="Checklist">

- Does turning the knob from one end to the other show all eight colours, in order?
- Is the ADC interrupt-driven, with nothing in the main loop?
- Held at a boundary, does the colour stay steady instead of flickering?

</Checklist>
