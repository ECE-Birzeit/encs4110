---
title: "Memory Game"
short: "Memory game"
order: 6
description: "A training assignment: the board shows a growing sequence of colours, and you repeat it with the two buttons. Arrays, random numbers, non-blocking timing and a state machine."
outline: deep
---

# Memory Game

The board flashes a sequence of colours, and you repeat it. Every time you get it right, the sequence grows by one. How long a sequence can you remember?

::: tip What it trains
**Level:** 3 of 4

- Showing a sequence without delay loops ([Non-blocking timing](/notes/non-blocking-timing))
- Arrays, random numbers, and a state machine with several states
:::

## The game

Two colours, one per button: **red is SW1**, **blue is SW2**.

1. Press either button to start. The board shows the sequence: each colour lit for 400 ms, with 200 ms dark between colours. The first round is one colour long.
2. Then it's your turn: press the buttons in the same order.
3. **All right:** the LED flashes green twice, one random colour is added to the end, and the next round shows the longer sequence.
4. **A wrong press:** the LED flashes red three times, and the game starts again from one colour.
5. Keep the longest sequence you repeated in `best`.

## Starter code

Start from this program. It compiles and runs, but does nothing yet. The provided part sets up the board: the LEDs and `set_leds()`, the two buttons, already debounced, calling **`on_press(button)`** once per press (0 is SW1, 1 is SW2), and **`ms`**, a millisecond clock. Everything under **Yours** is up to you: the comments say what each part is for, not how to write it. Add variables, states and functions as you need them.

<<< @/snippets/training/simon.c#yours{c}

::: details The whole starter program
<<< @/snippets/training/simon.c#full{c}
:::

## Stretch goals

- **Faster:** every 5 rounds, the colours are shown 50 ms shorter.
- **Three colours:** green is SW1 and SW2 pressed together.
- **Time limit:** more than 3 s between presses loses.
- **Sound:** a buzzer on a [PWM](/extras/pwm) pin, a different tone per colour.

::: details Hints
- States such as showing, player's turn, won, lost. While showing, presses are ignored.
- Random colours: `ms % 2` at the moment a colour is added. `ms` is 0 at reset, so add the first colour after the player's first press.
- Showing the sequence is a list of on and off steps, each with its own length: step through it with the elapsed-time check.
:::

<Checklist id="training-simon" title="Checklist">

- Does each round show the previous sequence plus exactly one new colour?
- Does a correct round flash green, and a wrong press flash red and restart?
- Are presses ignored while the board is showing the sequence?
- Does `best` keep your longest sequence?

</Checklist>
