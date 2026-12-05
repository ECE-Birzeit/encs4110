---
title: "Reaction-Time Game"
short: "Reaction-time game"
group: "Level 2"
order: 5
description: "A training assignment: measure how fast you react to a green light, with a random wait, false starts, and a best time. Buttons, a one-shot timer and a state machine."
outline: deep
---

# Reaction-Time Game

How fast can you press a button when a light turns green? Build a game that measures it to the millisecond, refuses to be fooled by guessing, and remembers your best time.

::: tip What it trains
**Level:** 2 of 4 (after Experiment 7)

- Buttons whose meaning depends on the state ([Experiment 6](/experiments/exp6-gpio-interrupts))
- A **one-shot** timer for the random wait, and measuring time ([Experiment 7](/experiments/exp7-timers))
- A state machine
:::

![State diagram of the reaction game. Idle: SW1 starts a random wait and goes to Waiting. Waiting, LED off: when the timer runs out the LED turns green and the game goes to Go; SW2 before that is a false start: red, back to Idle. Go, green: SW2 stores the reaction time, turns the LED blue for a success, and goes back to Idle. Presses not shown are ignored.](/images/exp7/reaction-game.svg)

## Task

- Press **SW1** to start a round: the RGB LED goes off.
- After a **random** wait of 1 to 3 seconds, it turns **green**.
- Press **SW2** as fast as you can: the LED turns **blue**, and the reaction time in milliseconds goes into `reaction`.
- Pressing SW2 **before** green is a **false start**: red, the round is lost, and green never comes.
- Keep the best time in `best` and count false starts in `false_starts`. A press with no arrow in the diagram is ignored.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add variables, states and functions as you need them.

<<< @/snippets/training/reaction-game.c{c}

## Stretch goals

- **Show the time** on four external LEDs as a bar: one LED per 100 ms faster than 500 ms.
- **Too slow:** no press within 1 s of green loses the round (yellow).
- **Two players:** SW1 and SW2 both wait for the same green; the first to press wins, a false start loses.

::: details Hints
- `GPIOF_Handler` is a `switch (state)`, and each `case` checks which button it was.
- The random wait: read a running timer at the moment SW1 is pressed, and use it modulo 2000, plus 1000, milliseconds.
- Measure the reaction with a second timer counting freely, or a SysTick millisecond counter: note it at green, subtract at the press.
- The wait's handler only turns green if the game is still waiting: a false start at the same instant may have ended the round.
:::

<Checklist id="training-reaction-game" title="Checklist">

- Does green come 1 to 3 s after SW1, a different wait each round?
- Does SW2 turn the LED blue, with your time (typically 200 to 400 ms) in `reaction`?
- Does `best` change only when you beat it?
- Does a false start turn red, count, and stop green from coming?

</Checklist>
