---
title: "Traffic Light"
short: "Traffic light"
order: 2
description: "A training assignment: a traffic light with a pedestrian button, as a state machine with timed phases. Buttons, non-blocking timing and states."
outline: deep
---

# Traffic Light

A traffic light that runs its cycle by itself, and lets a pedestrian cross sooner when they press the button.

::: tip What it trains
**Level:** 1 of 4 (after Experiment 6)

- A state machine with timed phases ([Non-blocking timing](/notes/non-blocking-timing))
- A button whose effect depends on the state ([Experiment 6](/experiments/exp6-gpio-interrupts))
:::

## What it does

The RGB LED is the car light: **green**, **yellow** (red and green together), **red**. Blue is the pedestrian's **walk** signal.

1. The normal cycle: green 6 s, yellow 2 s, red 6 s, and round again. Blue is on while red is.
2. **SW1** is the pedestrian button. Pressed during green, it cuts the green short: 1 more second of green, then yellow and red as usual.
3. During red, blue **blinks** for the last 2 seconds: hurry up.
4. A press during yellow or red does nothing more: the pedestrians are already getting their turn.

## Starter code

Start from this program. It compiles and runs, but does nothing yet. The provided part sets up the board: the LEDs and `set_leds()`, the two buttons, already debounced, calling **`on_press(button)`** once per press (0 is SW1, 1 is SW2), and **`ms`**, a millisecond clock. Everything under **Yours** is up to you: the comments say what each part is for, not how to write it. Add variables, states and functions as you need them.

<<< @/snippets/training/traffic-light.c#yours{c}

::: details The whole starter program
<<< @/snippets/training/traffic-light.c#full{c}
:::

## Stretch goals

- **Wait at least:** after a red, the green lasts at least 4 s, however soon the button is pressed again.
- **Night mode:** SW2 switches to a blinking yellow, and back to the normal cycle.
- **Count the crossings** and send the count to the PC over [UART](/experiments/exp10-uart) at every red.

::: details Hints
- Give each phase a name in an `enum`, and keep two things: the current phase, and the time it started.
- The main loop asks one question: has this phase lasted long enough? If so, go to the next one and note the time.
- The button doesn't change the light itself: it changes how long the current green lasts.
:::

<Checklist id="training-traffic-light" title="Checklist">

- Does the light run green, yellow, red on its own, with the right times?
- Does SW1 during green bring the red after about 3 s instead of up to 8 s?
- Does blue come on at red, and blink for its last 2 seconds?

</Checklist>
