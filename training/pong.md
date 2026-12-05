---
title: "LED Pong"
short: "LED Pong"
group: "Level 3"
order: 9
description: "A training assignment: a two-player Pong on four LEDs. The lit LED is the ball, SW1 and SW2 are the players, the knob sets the speed, and the RGB LED shows who scored. Timers, the ADC and buttons together."
outline: deep
---

# LED Pong

Two players, one ball, four LEDs. The ball runs along the LEDs; when it reaches your end, hit your button to send it back. Every return makes it faster. Miss it, or press too early, and your opponent scores.

::: tip What it trains
**Level:** 3 of 4 (after Experiment 9)

- A periodic timer whose period shrinks at run time ([Experiment 7](/experiments/exp7-timers))
- The ADC setting the starting speed ([Experiment 9](/experiments/exp9-adc))
- Two buttons whose meaning depends on where the ball is: a state machine with timing
:::

![Four LEDs on PD0 to PD3: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.](/images/training/four-leds.svg)

![LED Pong. The four LEDs are the court and the lit LED is the ball, moving one LED per step. SW1 is the left player and returns the ball when it is on the left LED (PD3); SW2 is the right player at PD0. A return speeds the ball up by 10%. Missing it, or pressing when the ball is not on your LED, gives the other player the point, shown on the RGB LED.](/images/training/pong.svg)

## Task

Connect four LEDs to PD0–PD3 in a row, PD3 on the left, and a potentiometer to PE3.

- **The ball** is the one lit LED. It moves one LED per timer time-out.
- **SW1** is the left player (PD3), **SW2** the right player (PD0). When the ball is on your LED, press your button to send it back the other way.
- **Every return** makes the ball 10% faster for the rest of the rally.
- **You lose the point** if the ball is on your LED and you don't press before its next step, or if you press while the ball isn't on your LED.
- **The score:** after each point, the RGB LED shows the scorer's colour (red for left, blue for right) for 1 s. First to 5 wins: the winner's colour blinks until either button is pressed for a new game.
- **The serve:** the player who lost the point serves; the ball waits on their LED until they press.
- **The knob** sets the starting speed of every rally, from 2 to 8 steps per second.
- Timer and ADC interrupts, interrupt-driven and debounced buttons, an empty main loop.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add variables, states and functions as you need them.

<<< @/snippets/training/pong.c{c}

## Stretch goals

- **Longer court:** eight LEDs, PD0–PD3 and PC4–PC7.
- **Spin:** a return in the first half of the step sends the ball back faster than a late one.
- **Score between rallies:** the score as two 2-bit numbers on the four LEDs.
- **Against the board:** SW2 is replaced by the board itself, which returns the ball with a chance that drops as the ball gets faster.

::: details Hints
- Keep the ball's position (0 to 3) and its direction (+1 or −1). The timer handler moves it, and checks whether it has just left a player's end without a press.
- "Before its next step" means the timer handler must know whether the player pressed during this step: a flag set by the button handler and checked at the next time-out.
- 10% faster: `load = load * 9 / 10`, written to `TAILR`. Reset it from the knob's reading at each serve.
- Use the knob's reading only at the serve. Writing it into `TAILR` on every ADC interrupt keeps restarting the count, and the timer never times out: the trap from the mock final.
:::

<Checklist id="training-pong" title="Checklist">

- Does the ball run back and forth, and come back when the right player presses in time?
- Does each return make it visibly faster, and does the knob change the starting speed?
- Does a late or early press give the point to the other player, with the right colour?
- Does the game end at 5, and does the loser serve?

</Checklist>
