---
title: "Memory Game"
short: "Memory game"
group: "Level 3"
order: 8
description: "A training assignment: a three-button game board, each button with its own LED. The board plays a growing sequence and you repeat it. External buttons and LEDs, timers, arrays and a state machine."
outline: deep
---

# Memory Game

Build a small game board: three coloured buttons, each with its own LED. The board plays a sequence on the LEDs, and you repeat it on the buttons. Every round the sequence grows by one. How long a sequence can you remember?

::: tip What it trains
**Level:** 3 of 4

- Three external buttons on one port, served by one interrupt handler
- Playing a sequence with timer interrupts ([Experiment 7](/experiments/exp7-timers))
- Arrays, random numbers, and a state machine
:::

![Left: three push buttons on PE0, PE1 and PE2, each to GND, and three LEDs, red, green and blue, on PD0, PD1 and PD2, each through a 330 ohm resistor to GND; each button sits next to its LED. Right: the board plays a sequence that grows by one colour each round, and you repeat it with the buttons.](/images/training/memory.svg)

## Task

Wire three LEDs (red, green, blue) to **PD0–PD2** and three push buttons to **PE0–PE2**, as in the figure. Put each button next to its LED: the red button is PE0, green PE1, blue PE2.

- Press any button to start. The board **plays** the sequence on the LEDs: each LED on for 400 ms, then 200 ms dark.
- Then it's your turn: press the buttons in the same order. Each press lights its own LED while you press it.
- **All right:** all three LEDs flash twice, one random colour is added, and the next round plays the longer sequence.
- **A wrong press:** the red LED flashes three times, and the game starts again from one colour. Keep your longest sequence in `best`.
- Presses are ignored while the board is playing. The three buttons are interrupt-driven and debounced.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add variables, states and functions as you need them.

<<< @/snippets/training/simon.c{c}

## Stretch goals

- **Faster:** every 5 rounds, each LED is on 50 ms shorter.
- **Time limit:** more than 3 s between presses loses.
- **Score:** show the round on the onboard RGB LED, or on four more LEDs in binary.
- **Sound:** a buzzer on a [PWM](/extras/pwm) pin plays a different tone for each colour.

::: details Hints
- The buttons are set up like SW1, but on Port E: inputs, pull-ups, falling-edge interrupts. One handler, `GPIOE_Handler`, serves all three: `GPIOE->MIS` says which one. Port E needs no unlocking.
- Debounce them as in [Debouncing with SysTick](/notes/debouncing), Example 2, with `pin[]` holding PE0, PE1 and PE2, and Port E's registers instead of Port F's.
- Random colours: a running timer's value at the moment of a press, modulo 3.
- Playing the sequence is a list of steps (LED on, gap, LED on, ...): a one-shot timer, reloaded at each step, walks through it.
:::

<Checklist id="training-simon" title="Checklist">

- Does each round play the previous sequence plus exactly one new colour?
- Does each button light its own LED and count as its colour?
- Does a correct round flash all three LEDs, and a wrong press flash red and restart?
- Are presses ignored while the board is playing?

</Checklist>
