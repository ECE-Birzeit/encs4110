---
title: "Tap-Tempo Metronome"
short: "Tap-tempo metronome"
order: 4
description: "A training assignment: tap a rhythm on a button and the board keeps beating at that tempo. Measuring time between presses, averaging, and non-blocking timing."
outline: deep
---

# Tap-Tempo Metronome

Tap a few beats on SW1 and the board picks up your tempo and keeps the beat on the LED, like the tap button on a guitar pedal.

::: tip What it trains
**Level:** 2 of 4

- Measuring the time between presses
- Averaging, and integer arithmetic
- Running a steady beat without delay loops ([Non-blocking timing](/notes/non-blocking-timing))
:::

## What it does

1. **Tap SW1** in a steady rhythm. From the fourth tap on, the tempo is the average time between your last four taps.
2. The LED **flashes** on every beat, 50 ms on: **red** on the first beat of every four, **green** on the others.
3. **SW2** starts and stops the beat.
4. A pause of more than 2 seconds between taps starts a new measurement: the old taps are forgotten.
5. `bpm` (beats per minute) is up to date in the Watch window: 500 ms between beats is 120 BPM.

## Starter code

Start from this program. It compiles and runs, but does nothing yet. The provided part sets up the board: the LEDs and `set_leds()`, the two buttons, already debounced, calling **`on_press(button)`** once per press (0 is SW1, 1 is SW2), and **`ms`**, a millisecond clock. Everything under **Yours** is up to you: the comments say what each part is for, not how to write it. Add variables, states and functions as you need them.

<<< @/snippets/training/metronome.c#yours{c}

::: details The whole starter program
<<< @/snippets/training/metronome.c#full{c}
:::

## Stretch goals

- **Fine tune:** a long press on SW1 makes it 1 BPM faster, on SW2 1 BPM slower ([Long presses](/notes/long-press)).
- **Hear it:** a buzzer on a [PWM](/extras/pwm) pin clicks on each beat, higher on the first.
- **Show the BPM** on the [I2C LCD](/extras/i2c-lcd).
- **Time signature:** choose 3 or 4 beats per bar.

::: details Hints
- Keep the times of the last few taps in a small array, and average the gaps between them.
- BPM is `60000 / beat_ms`.
- For a beat that doesn't drift, plan each beat from the last planned one (`next += beat_ms`), not from when the loop noticed it.
:::

<Checklist id="training-metronome" title="Checklist">

- After four steady taps, does the LED keep your rhythm?
- Is `bpm` close to the tempo you tapped (check against a phone metronome)?
- Is the first beat of every four red?
- Does SW2 start and stop it, and a long pause start a new measurement?

</Checklist>
