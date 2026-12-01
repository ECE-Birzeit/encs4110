---
title: "Memory Game"
short: "Memory game"
order: 2
description: "A training assignment: the board shows a growing sequence of colours, and you repeat it with the two buttons. Arrays, random numbers, non-blocking timing and a state machine."
outline: deep
---

# Memory Game

The board flashes a sequence of colours, and you repeat it. Every time you get it right, the sequence grows by one. How long a sequence can you remember?

::: tip What it trains
**Level:** 3 of 4

- Buttons and debouncing ([Experiment 6](/experiments/exp6-gpio-interrupts), [Debouncing with SysTick](/notes/debouncing))
- Showing a sequence without delay loops ([Non-blocking timing](/notes/non-blocking-timing))
- Arrays, random numbers, and a state machine with more states
:::

## The game

Two colours, one per button: **red is SW1**, **blue is SW2**.

1. The board shows the sequence: each colour lit for 400 ms, with 200 ms dark between colours. The first round is one colour long.
2. Then it's your turn: press the buttons in the same order. Each press lights its colour while the button is down.
3. **All right:** the LED flashes green twice, one random colour is added to the end, and the next round shows the longer sequence.
4. **One wrong press:** the LED flashes red three times, `score` keeps the length you reached, and the game restarts from one colour.
5. Keep the best length in `best`. Press both buttons together to start a new game at any time.

## Stretch goals

- **Faster:** every 5 rounds, the colours are shown 50 ms shorter, down to 150 ms.
- **Three colours:** green is SW1 and SW2 pressed together.
- **Time limit:** if you wait more than 3 seconds between presses, you lose.
- **Sound:** a buzzer on a [PWM](/extras/pwm) pin plays a different tone for each colour.
- **Score on screen:** show the round and the best on the [I2C LCD](/extras/i2c-lcd).

::: details Hints
- Keep the sequence in an array, `uint8_t seq[32]`, with `len` for its length and `pos` for how far the player has got.
- Random colours: start a counter that SysTick increments every millisecond; the time of each press is random enough, so `seq[len] = ms % 2` when you add one.
- States: `SHOWING`, `PLAYER`, `WON`, `LOST`. While `SHOWING`, the main loop uses the [elapsed-time check](/notes/non-blocking-timing) to step through `seq[]`; button presses are ignored.
- In `PLAYER`, each press compares the button with `seq[pos]`: the same, `pos++`, and at `pos == len` go to `WON`; different, go to `LOST`.
- "Both together": when one button's press arrives, wait until 50 ms have passed and check whether the other was pressed too.
:::

<Checklist id="training-simon" title="Checklist">

- Does round 1 show one colour, and each round add exactly one?
- Is the sequence the same as before, plus one new colour at the end?
- Does a correct round flash green, and a wrong press flash red and restart?
- Does `best` keep your longest sequence across games?

</Checklist>
