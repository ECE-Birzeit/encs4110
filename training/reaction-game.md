---
title: "Reaction-Time Game"
short: "Reaction-time game"
order: 3
description: "A training assignment: measure how fast you react to a green light, with a random wait, false starts, and a best time. Buttons, a one-shot timer and a state machine."
outline: deep
---

# Reaction-Time Game

How fast can you press a button when a light turns green? Build a game that measures it to the millisecond, refuses to be fooled by guessing, and remembers your best time.

::: tip What it trains
**Level:** 2 of 4 (after Experiment 7)

- Buttons whose meaning depends on the state ([Experiment 6](/experiments/exp6-gpio-interrupts))
- A **one-shot** timer for the random wait ([Experiment 7](/experiments/exp7-timers))
- A **state machine**
:::

## The game

1. Press **SW1** to start a round. The LED goes off.
2. After a **random** wait of 1 to 3 seconds, the LED turns **green**.
3. Press **SW2** as fast as you can. The LED turns **blue**, and your reaction time in milliseconds goes into `reaction`.
4. Pressing SW2 **before** green is a **false start**: the LED turns **red**, the round is lost, and green never comes.
5. Keep the **best** time in `best`, and count false starts in `false_starts`.

The game is always in one of three states, and each event moves it along an arrow:

![State diagram of the reaction game. Idle: SW1 starts a random wait and goes to Waiting. Waiting, LED off: when Timer1A runs out the LED turns green and the game goes to Go; SW2 before that is a false start: red, back to Idle. Go, green: SW2 stores the reaction time, turns the LED blue for a success, and goes back to Idle. Presses not shown are ignored.](/images/exp7/reaction-game.svg)

A press with no arrow from the current state is ignored.

## Starter code

Start from this program. It compiles and runs, but does nothing yet. The provided part sets up the board: the LEDs and `set_leds()`, the two buttons, already debounced, calling **`on_press(button)`** once per press (0 is SW1, 1 is SW2), and **`ms`**, a millisecond clock. Everything under **Yours** is up to you: the comments say what each part is for, not how to write it. Add variables, states and functions as you need them.

<<< @/snippets/training/reaction-game.c#yours{c}

::: details The whole starter program
<<< @/snippets/training/reaction-game.c#full{c}
:::

## Stretch goals

- **Too slow:** no press within 1 s of green loses the round (yellow).
- **Rounds of five:** after five rounds, blink once for every 100 ms of your average.
- **Two players:** SW1 and SW2 are two players waiting for the same green. The first to press wins; a false start loses straight away.
- **Show it** on the [I2C LCD](/extras/i2c-lcd), or send it to the PC over [UART](/experiments/exp10-uart).

::: details Hints
- `on_press()` is a `switch (state)`, and each `case` checks which button it was.
- A random wait: `1000 + ms % 2000`, from the moment SW1 was pressed.
- Timer1A counts clock cycles: 50,000 per millisecond. The [32-bit formula](/experiments/exp7-timers) gives the load value.
- When the wait runs out, the timer handler only turns green if the game is still waiting: a false start at the same moment may already have ended the round.
:::

<Checklist id="training-reaction-game" title="Checklist">

- Does green come 1 to 3 s after SW1, a different wait each round?
- Does SW2 turn the LED blue with your time (typically 200 to 400 ms) in `reaction`?
- Does `best` change only when you beat it?
- Does a false start turn red, count, and stop green from coming?

</Checklist>
