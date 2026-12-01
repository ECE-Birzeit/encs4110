---
title: "Debouncing with SysTick"
short: "Debouncing with SysTick"
order: 1
description: "Make every button press count exactly once: act on the press, mask the button, and let a 1 ms SysTick unmask it after the release has settled. Works for held buttons and for several buttons at once."
outline: deep
---

# Debouncing with SysTick

A push button doesn't close cleanly. For the first few milliseconds its contacts bounce, and one press makes several edges. With an interrupt on the falling edge, one press can run the handler two or three times: a counter skips, a toggle cancels itself out. This note shows a way to debounce that counts every press exactly once, reacts instantly, survives a held button, and works for any number of buttons.

## The idea

1. **Act on the first edge.** The GPIO handler does the button's job immediately, so there's no delay between the press and the response.
2. **Then stop listening to that button.** The handler masks the button in `IM`. Its bounces still happen, but they can't interrupt any more.
3. **Listen again only once it's been released and quiet.** SysTick runs every millisecond. For each masked button, it counts how long the button has been **up**. Any moment it reads **down** (held, or a bounce) resets the count. After 20 ms up in a row, SysTick clears the flags the release left in `ICR` and unmasks the button.

Follow one press: the first falling edge runs the handler and the action happens. The press bounces and the hold are ignored, because the button is masked. The release bounces keep resetting the count. 20 ms after the last bounce, the button is listened to again.

**A held button** stays masked for as long as it's held: it reads down, so the up count never starts. Holding never repeats the action, and the release never counts as a press. Since SysTick is already watching the held button, it can also time the hold and report a **long press**.

## The program

SW1 toggles the red LED, SW2 toggles the blue one, and holding either for a second turns both off. Every button has its own counters, so the two never get in each other's way.

<<< @/snippets/notes/debounce.c#full{c}

- **`pin[]`** holds each button's bit, so the handlers loop over the buttons instead of repeating code. A third button is one more entry and `BUTTONS = 3`.
- **`GPIOF_Handler`** checks `MIS` for each button, because two can be pending at once. For each one that fired, it clears the flag, masks it, resets its counters, and calls `on_press()`.
- **`SysTick_Handler`** skips buttons that aren't masked. For a masked one, down resets `up_ms` and counts the hold in `down_ms`; up counts `up_ms`, and at `SETTLE_MS` the button is unmasked.
- **`on_long_press()`** runs once per hold, exactly when `down_ms` reaches `LONG_MS`, and not again until the button has been released and pressed again.

## Several buttons: the priority line

The last line of the setup matters:

```c
NVIC_SetPriority(SysTick_IRQn, 0);              // Same priority as GPIOF
```

`SysTick_Config` gives SysTick the lowest priority, 7, and GPIOF starts at 0, the highest. With those defaults, `GPIOF_Handler` can interrupt `SysTick_Handler` halfway through a line like `GPIOF->IM |= pin[b];`. That line is three steps (read `IM`, change one bit, write `IM` back). If SW2's press lands between the read and the write, `GPIOF_Handler` masks SW2, and then SysTick writes back the old `IM`, with SW2 still unmasked. SW2's bounces get through, and a press counts twice.

Interrupts at the **same** priority never interrupt each other, so giving SysTick priority 0 makes every change to `IM` complete before the other handler can start. It also means `on_press()` and `on_long_press()` can both write `GPIOF->DATA` safely. See [Interrupts done right](/notes/interrupts) for the rules.

::: details Other ways to fix the same problem
- **A critical section:** keep SysTick at 7, and in `SysTick_Handler` wrap the two `IM` lines in `__disable_irq();` and `__enable_irq();`. Nothing can interrupt in between.
- **A `ready` flag per button** instead of masking: `GPIOF_Handler` acts on a falling edge only while the button's flag is set, then clears it; SysTick sets it again 20 ms after the release. The bounces still interrupt, but they're ignored. The only shared variable is one flag per button, so there's nothing to interrupt halfway through.
:::

## What not to do

::: details "Ignore presses for 150 ms after the last one"
The common version, `if (ms - last_press >= 150) { act; last_press = ms; }`, times from the last **press**. Hold the button for more than 150 ms and let go: the release bounces include falling edges, the last press was long ago, and the action happens again on release. Waiting for a settled release closes that hole.
:::

::: details "After an edge, wait until the pin has been quiet, then read it"
This reads the pin a few milliseconds after the **last** edge. After a release, the last edge is a release bounce, and if the pin is read just as a bounce pulls it low, the release looks like a press. Acting on the first falling edge, and then ignoring the button until it's been up for a while, never has to guess.
:::

::: details Delay loops in the handler
A delay inside `GPIOF_Handler` blocks everything of the same or lower priority, including SysTick, for the whole delay. With a SysTick-based `delay_ms()`, it never returns at all, because SysTick can't run inside a higher-priority handler.
:::
