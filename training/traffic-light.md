---
title: "Traffic Light"
short: "Traffic light"
order: 2
description: "A training assignment: a traffic light on four external LEDs with a pedestrian button, driven by a periodic timer. Timers, a state machine and button interrupts."
outline: deep
---

# Traffic Light

A traffic light that runs its cycle by itself, and lets a pedestrian cross sooner when they press the button.

::: tip What it trains
**Level:** 1 of 4 (after Experiment 7)

- A periodic timer interrupt as the clock of a state machine ([Experiment 7](/experiments/exp7-timers))
- A button whose effect depends on the state
:::

![The traffic light on PD0 to PD3: car red, car yellow, car green and the walk LED, each through a 330 ohm resistor to GND.](/images/training/traffic-wiring.svg)

![Two time lines of the traffic light. Normal: green 6 s, yellow 2 s, red 6 s, and the walk LED on during red, blinking for its last 2 s. With SW1 pressed 2 s into green: green ends 1 s later, then yellow and red as usual.](/images/training/traffic-light.svg)

## Task

Connect four LEDs to PD0–PD3: car red, car yellow, car green, and a white (or any colour) walk light.

- The cycle: **green 6 s**, **yellow 2 s**, **red 6 s**, and round again. Exactly one car light is on at a time.
- The walk light is on while the cars have red, and **blinks** for the last 2 seconds of red.
- **SW1** is the pedestrian button. Pressed during green, it cuts the green short: 1 more second of green, then yellow and red as usual. During yellow or red it does nothing.
- The timing comes from a timer interrupt, not delay loops.

## Starter code

Port F, Port D and `show(leds)` are provided. The structure of the past final exams: one function per job, empty for you to fill in. All the work happens in the handlers; the main loop stays empty.

<<< @/snippets/training/traffic-light.c#yours{c}

::: details The whole starter program, with the provided part
<<< @/snippets/training/traffic-light.c#full{c}
:::

## Stretch goals

- **Minimum green:** after a red, the green lasts at least 4 s, however soon the button is pressed.
- **Night mode:** SW2 switches to a blinking yellow, and back.
- **Second street:** use the onboard RGB LED as the cross street's light, red whenever this street isn't.

::: details Hints
- A periodic tick of 0.5 s makes every time here a whole number of ticks, the blinking included.
- Keep two things: the current phase, and how many ticks it has lasted. The timer handler counts, and moves to the next phase when the count reaches that phase's length.
- The button doesn't change the lights itself: it shortens how long the current green has left.
:::

<Checklist id="training-traffic-light" title="Checklist">

- Does the light run green, yellow, red by itself, with the right times?
- Does SW1 during green bring the red about 3 s later instead of up to 8 s?
- Is the walk light on during red, blinking for its last 2 s?
- Is SW1 ignored during yellow and red?

</Checklist>
