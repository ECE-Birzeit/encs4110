---
title: "Long Presses"
short: "Long presses"
group: "Programming patterns"
order: 2
description: "React to a held button: a long press after one second, then auto-repeat while it's still held, on top of the SysTick debounce."
outline: deep
---

# Long Presses

[Debouncing with SysTick](/notes/debouncing) makes a held button do nothing: it stays masked until it's released. That's the right default, but sometimes holding should mean something: hold to reset, hold to switch modes, or hold to keep counting, like the buttons on a clock. SysTick is already watching the button every millisecond while it's masked, so timing the hold costs only a counter.

## The program

SW1 adds one to `count` on every press, at once, and toggles the green LED. Held for a second, it lights red (the long press) and from then on keeps adding one every 200 ms until it's released.

<<< @/snippets/notes/long-press.c#full{c}

## How it works

- **The press** is Example 1's from the debouncing note, with one more line: `down_ms = 0`, so every hold is timed from the press.
- **While SW1 is held** (masked, reading down), SysTick adds one to `down_ms` every millisecond.
- **`down_ms == LONG_MS`** is true for exactly one tick per hold, so the long-press action happens once, however long the button stays down.
- **Auto-repeat:** from `LONG_MS` on, `(down_ms - LONG_MS) % REPEAT_MS == 0` is true every 200 ticks, so `count` keeps going up while the button is held.
- **The release** is the usual one: 20 ms up, then unmask. It also clears the red LED.

Both handlers change `count` and `GPIOF->DATA`, so SysTick gets the same priority as GPIOF, as in the debouncing note's Example 2.

## Short or long, but not both

Here a press always does its short action at once, and a hold adds the long one. For a button whose short and long presses do **different** things (tap for "next", hold for "reset"), the short action can't happen at the press: you don't know yet whether it will be held. Move it to the release instead:

- In `GPIOF_Handler`, don't act: only mask and reset the counts.
- In SysTick, at `down_ms == LONG_MS`, do the long action.
- At the settled release (`++up_ms == 20`), do the short action only if `down_ms < LONG_MS`.

The short action then comes 20 ms after the release instead of at the press: too short to notice.

::: tip Several buttons
Make `down_ms` an array, as `up_ms` is in the debouncing note's Example 2, and give each button its own `LONG_MS` action.
:::
