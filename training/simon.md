---
title: "Memory Game"
short: "Memory game"
order: 8
description: "A training assignment: the board shows a growing sequence of three colours, and you repeat it with three buttons, one of them external. Arrays, timers, a second GPIO port and a state machine."
outline: deep
---

# Memory Game

The board flashes a sequence of colours, and you repeat it. Every round the sequence grows by one. How long a sequence can you remember?

::: tip What it trains
**Level:** 3 of 4

- A third button on another port, with its own interrupt handler
- Showing a sequence with timer interrupts ([Experiment 7](/experiments/exp7-timers))
- Arrays, random numbers, and a state machine
:::

![Left: a third button between PE0 (J2.3) and GND (J2.1), using PE0's internal pull-up; SW1 is red, SW2 is green, the external button is blue. Right: the board shows a sequence that grows by one colour each round, and you repeat it with the buttons.](/images/training/memory.svg)

## Task

Connect a push button between **PE0** and **GND**, as in the figure. Three buttons, three colours: **SW1 red**, **SW2 green**, **PE0 blue**.

- Press any button to start. The board shows the sequence on the RGB LED: each colour 400 ms, then 200 ms dark.
- Then it's your turn: press the buttons in the same order. Each press lights its colour briefly.
- **All right:** two green flashes, one random colour is added, and the next round shows the longer sequence.
- **A wrong press:** three red flashes, and the game starts again from one colour. Keep your longest sequence in `best`.
- Presses are ignored while the board is showing the sequence. All three buttons are interrupt-driven and debounced.

## Starter code

The structure of the past final exams: one function per job, empty for you to fill in. All the work happens in the handlers; the main loop stays empty.

<<< @/snippets/training/simon.c#yours{c}

## Stretch goals

- **Faster:** every 5 rounds, each colour is shown 50 ms shorter.
- **Time limit:** more than 3 s between presses loses.
- **Score:** show the round on four external LEDs in binary.
- **Sound:** a buzzer on a [PWM](/extras/pwm) pin plays a different tone per colour.

::: details Hints
- PE0 is set up like SW1, on Port E: input, pull-up, falling-edge interrupt, `GPIOE_Handler`, `NVIC_EnableIRQ(GPIOE_IRQn)`. No unlocking needed.
- Debounce all three as in [Debouncing with SysTick](/notes/debouncing), Example 2, with a third entry for PE0 (its own port, so check `GPIOE`'s registers for it).
- Random colours: a running timer value at the moment of a press, modulo 3.
- Showing the sequence is a list of steps (colour on, gap, colour on, ...): a one-shot timer, reloaded at each step, walks through it.
:::

<Checklist id="training-simon" title="Checklist">

- Does each round show the previous sequence plus exactly one new colour?
- Do all three buttons work, with the right colours?
- Does a correct round flash green, and a wrong press flash red and restart?
- Are presses ignored while the sequence is being shown?

</Checklist>
