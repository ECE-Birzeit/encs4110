---
title: "Reaction-Time Game"
short: "Reaction-time game"
order: 1
description: "A training assignment: measure how fast you react to a green light, with a random wait, false starts, and a best time. Buttons, a one-shot timer and a state machine."
outline: deep
---

# Reaction-Time Game

How fast can you press a button when a light turns green? Build a game that measures it to the millisecond, refuses to be fooled by guessing, and remembers your best time.

::: tip What it trains
**Level:** 2 of 4 (after Experiment 7)

- Button interrupts and debouncing ([Experiment 6](/experiments/exp6-gpio-interrupts), [Debouncing with SysTick](/notes/debouncing))
- A **one-shot** timer for the random wait, and a millisecond clock ([Experiment 7](/experiments/exp7-timers))
- A **state machine**: what a button does depends on where the game is
:::

## The game

1. Press **SW1** to start a round. The LED goes off.
2. After a **random** wait of 1 to 3 seconds, the LED turns **green**.
3. Press **SW2** as fast as you can. The LED turns **blue**, and your reaction time in milliseconds is stored in `reaction`.
4. Pressing SW2 **before** green is a **false start**: the LED turns **red**, the round is lost, and green never comes.
5. Keep the **best** (smallest) time so far in `best`, and count false starts in `false_starts`.

Watch `reaction`, `best` and `false_starts` in the Watch window.

The game is always in one of three states, and each event moves it along an arrow:

![State diagram of the reaction game. Idle: SW1 starts a random wait and goes to Waiting. Waiting, LED off: when Timer1A runs out the LED turns green and the game goes to Go; SW2 before that is a false start: red, back to Idle. Go, green: SW2 stores the reaction time, turns the LED blue for a success, and goes back to Idle. Presses not shown are ignored.](/images/exp7/reaction-game.svg)

A press with no arrow from the current state is ignored: SW2 while idle, and SW1 once a round has started.

## Stretch goals

- **Rounds of five:** after five rounds, blink the LED once for every 100 ms of your average time.
- **Too slow:** if you haven't pressed SW2 within 1 second of green, the round is lost (yellow: red and green together).
- **Show it:** print the time and the best on the [I2C LCD](/extras/i2c-lcd), or send them to a PC over [UART](/experiments/exp10-uart).
- **Two players:** SW1 and SW2 are two players, both waiting for green. The first to press wins; a false start loses straight away.

::: details Hints
- Use an `enum` for the states: `enum { IDLE, WAITING, GO } state;`, and one function, `on_press(button)`, with a `switch (state)` inside. Each `case` checks which button it was.
- The random wait: nobody presses SW1 at the same millisecond twice, so `1000 + ms % 2000` is random enough.
- Timer1A, 32-bit **one-shot** (`TAMR = 0x1`), loaded with the wait in clock cycles (`50000 * wait_ms - 1`) and started when the round starts. Its handler turns the LED green, stores `go_ms = ms`, and goes to `GO`, but only if the state is still `WAITING`: a false start at the very moment the wait ends may already have ended the round.
- On a false start, stop the timer (clear `TAEN`) and clear its flag, so green never comes.
- Two buttons: debounce them as in [Debouncing with SysTick](/notes/debouncing), Example 2.
:::

<Checklist id="training-reaction" title="Checklist">

- Does SW1 turn the LED off, and green come 1 to 3 s later, a different wait each round?
- Does SW2 turn it blue, with your time (typically 200 to 400 ms) in `reaction`?
- Does `best` change only when you beat it?
- A false start: red, `false_starts` up by one, and green never comes?
- Are SW2 while idle and SW1 during a round ignored?

</Checklist>
