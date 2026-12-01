---
title: "Electronic Dice"
short: "Electronic dice"
order: 1
description: "A training assignment: roll a dice with a button. The LEDs spin and slow down, then blink the result. Buttons, randomness and non-blocking timing."
outline: deep
---

# Electronic Dice

Press a button and the LED spins through its colours, slowing down like a rolling dice, then blinks the number it landed on.

::: tip What it trains
**Level:** 1 of 4 (after Experiment 6)

- Buttons ([Experiment 6](/experiments/exp6-gpio-interrupts))
- Timing several things without delay loops ([Non-blocking timing](/notes/non-blocking-timing))
- Getting a random number without a random-number generator
:::

## The game

1. Press **SW1** to roll. The LED cycles red, green, blue, fast at first, then slower and slower, for about two seconds.
2. It stops, and the green LED **blinks the result**, 1 to 6 times, slowly enough to count.
3. Press **SW2** to see the last result again.
4. A press of SW1 while the dice is rolling is ignored.

## Starter code

Start from this program. It compiles and runs, but does nothing yet. The provided part sets up the board: the LEDs and `set_leds()`, the two buttons, already debounced, calling **`on_press(button)`** once per press (0 is SW1, 1 is SW2), and **`ms`**, a millisecond clock. Everything under **Yours** is up to you: the comments say what each part is for, not how to write it. Add variables, states and functions as you need them.

<<< @/snippets/training/dice.c#yours{c}

::: details The whole starter program
<<< @/snippets/training/dice.c#full{c}
:::

## Stretch goals

- **Two dice:** red blinks the first, blue the second, and the total is in a variable you can watch.
- **Fair?** Roll 600 times automatically and count each result in an array. Is each number close to 100?
- **Show the face:** the result on the [I2C LCD](/extras/i2c-lcd) as a number, or as dots drawn with characters.

::: details Hints
- A person can't press the button at the same millisecond twice, so the time of the press is random enough: `ms % 6 + 1`.
- "Slower and slower": keep the time between colour changes in a variable, and make it a bit longer after each change.
- The blinks are on and off steps too: count them in the main loop, timed with `ms`, the same way as the spinning.
:::

<Checklist id="training-dice" title="Checklist">

- Does the LED spin and slow down for about two seconds, then blink 1 to 6 times?
- Over ten rolls, do you see different results?
- Does SW2 repeat the last result, and is SW1 ignored mid-roll?

</Checklist>
