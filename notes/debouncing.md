---
title: "Debouncing with SysTick"
short: "Debouncing with SysTick"
group: "Programming patterns"
order: 1
description: "Make every button press count exactly once: act on the press, mask the button, and let a 1 ms SysTick unmask it once the release has settled. One button, then several."
outline: deep
---

# Debouncing with SysTick

A push button doesn't close cleanly. For the first few milliseconds its contacts bounce, and one press makes several edges. With an interrupt on the falling edge, one press can run the handler two or three times: a counter skips, a toggle cancels itself out. This note shows a debounce that counts every press exactly once, reacts at once, ignores a held button, and works for any number of buttons.

## The idea

1. **Act on the first edge.** The GPIO handler does the button's job immediately: no delay between the press and the response.
2. **Then stop listening to that button.** The handler masks the button in `IM`. Its bounces still happen, but they can't interrupt any more.
3. **Listen again once it's released and quiet.** SysTick runs every millisecond. While the button is masked, SysTick counts how long it has been **up**; any moment it reads **down** (held, or a bounce) starts the count again. After 20 ms up in a row, SysTick clears the flags the release bounces left in `ICR` and unmasks the button.

Follow one press: the first falling edge runs the handler, and the action happens. The press bounces and the hold are ignored, because the button is masked. The release bounces keep restarting the count. 20 ms after the last one, the button is listened to again. A button held for a minute stays masked for a minute, and its release never counts as a press.

## Mask the interrupt, or use a ready flag?

There are two ways to ignore the bounces:

| | Mask the button in `IM` | A `ready` flag per button |
| --- | --- | --- |
| The bounces | Never reach the CPU | Each one still runs the handler, which ignores it |
| The handler runs | Once per press | Several times per press |
| Shared between the two handlers | `IM`, a register both change | One flag per button |
| Several buttons | Needs SysTick and GPIO at the same priority (Example 2) | Works at any priorities |

**Use masking.** The handler runs exactly once per press, so whatever it does happens once, with nothing to filter. The only care it needs is with several buttons, and that's one line (Example 2). A ready flag is the fallback when the two handlers can't share a priority: the extra handler runs it costs are only a few microseconds per press.

## Example 1: One button

SW1 steps the LED through red, green and blue. Every press is exactly one step, never on release, however long you hold.

<<< @/snippets/notes/debounce-one.c#full{c}

:::: details Code explanation
**Step 1: The variables**

<<< @/snippets/notes/debounce-one.c#vars{c}

`up_ms` is SysTick's count of how long SW1 has been up. All three are `volatile`, because handlers change them.

**Step 2: The press**

<<< @/snippets/notes/debounce-one.c#gpio{c}

The handler clears SW1's flag, masks SW1 with `IM &= ~(1 << 4)`, starts `up_ms` from 0, and only then does the job. From here until SysTick unmasks it, SW1 can't interrupt.

**Step 3: The release**

<<< @/snippets/notes/debounce-one.c#systick{c}

- While SW1 is unmasked there's nothing to do, so SysTick returns at once.
- While it's masked, a down reading (SW1 held, or a bounce) sets `up_ms` back to 0. An up reading adds one.
- At 20, the release has settled: `ICR` clears the flags its bounces left behind, so they can't fire the moment SW1 is unmasked, and `IM |= (1 << 4)` listens again.

**Step 4: `main`**

<<< @/snippets/notes/debounce-one.c#main{c}

Port F is set up as in [Experiment 6](/experiments/exp6-gpio-interrupts): SW1 an input with its pull-up, interrupting on the falling edge. SysTick starts **after** Port F, because its handler reads SW1.

With one button, the two handlers never collide: while SysTick is changing `IM`, SW1 is masked, so `GPIOF_Handler` can't run.
::::

## Example 2: Several buttons

The same idea for SW1 and SW2: SW1 steps the colour forward, SW2 back. Each button has its own count and is masked on its own, so pressing one never blocks the other. One extra line in `main`, `NVIC_SetPriority(SysTick_IRQn, 0)`, keeps the two handlers from colliding (Step 5 explains why).

<<< @/snippets/notes/debounce-many.c#full{c}

:::: details Code explanation
**Step 1: One entry per button**

<<< @/snippets/notes/debounce-many.c#vars{c}

The button bits go in an array, `pin[]`, and `up_ms` becomes one count per button. A third button is one more entry in `pin[]` and `BUTTONS = 3`.

**Step 2: The action**

<<< @/snippets/notes/debounce-many.c#action{c}

The button's job moves into `on_press(b)`, called with the button's number.

**Step 3: The press**

<<< @/snippets/notes/debounce-many.c#gpio{c}

The handler checks `MIS` for **each** button, because two can be pending at once, and masks only the ones that fired.

**Step 4: The release**

<<< @/snippets/notes/debounce-many.c#systick{c}

Example 1's SysTick handler, once per button.

**Step 5: The priority line**

`main` is Example 1's with PF0 unlocked for SW2, plus one line after `SysTick_Config`:

```c
NVIC_SetPriority(SysTick_IRQn, 0);              // Same as GPIOF: neither can interrupt the other
```

`SysTick_Config` gives SysTick the lowest priority, 7; GPIOF stays at 0, the highest. With those, `GPIOF_Handler` can interrupt `SysTick_Handler` in the middle of `GPIOF->IM |= pin[b];`, which is three steps: read `IM`, set a bit, write `IM` back. If SW2 is pressed between SysTick's read and its write, `GPIOF_Handler` masks SW2, and SysTick then writes back the old `IM`, with SW2 unmasked again. SW2's bounces get through, and its press counts twice.

Interrupts at the **same** priority never interrupt each other, so with SysTick at 0, every change to `IM` finishes before the other handler starts. The same line makes it safe for both handlers to write `GPIOF->DATA`. The rules are in [Interrupts done right](/notes/interrupts).
::::

::: details The same with ready flags
If SysTick has to stay at the lowest priority, swap masking for one flag per button. Nothing is shared but the flags, and each flag is only cleared by `GPIOF_Handler` and only set by SysTick:

```c
volatile uint32_t ready[BUTTONS] = { 1, 1 };

void GPIOF_Handler(void)
{
	for (int b = 0; b < BUTTONS; b++)
		if (GPIOF->MIS & pin[b])
		{
			GPIOF->ICR = pin[b];                    // Bounces still interrupt: clear and...
			if (ready[b])                           // ...act only on the first edge
			{
				ready[b] = 0;
				up_ms[b] = 0;
				on_press(b);
			}
		}
}

void SysTick_Handler(void)
{
	for (int b = 0; b < BUTTONS; b++)
	{
		if (ready[b])
			continue;
		if ((GPIOF->DATA & pin[b]) == 0)
			up_ms[b] = 0;
		else if (++up_ms[b] == 20)
			ready[b] = 1;                           // Settled: the next edge is a press
	}
}
```
:::

## What not to do

::: details "Ignore presses for 150 ms after the last one"
The common version, `if (ms - last_press >= 150) { act; last_press = ms; }`, times from the last **press**. Hold the button for more than 150 ms and let go: the release bounces include falling edges, the last press was long ago, and the action happens again on release. Waiting for a settled release closes that hole.
:::

::: details "After an edge, wait until the pin is quiet, then read it"
This reads the pin a few milliseconds after the **last** edge. After a release, the last edge is a release bounce, and if the pin is read just as a bounce pulls it low, the release looks like a press. Acting on the first falling edge, and then ignoring the button until it has been up for a while, never has to guess.
:::

::: details Delay loops in the handler
A delay inside `GPIOF_Handler` blocks everything of the same or lower priority, including SysTick, for the whole delay. A SysTick-based `delay_ms()` there never returns at all, because SysTick can't run inside a higher-priority handler.
:::

To also react to a button being **held**, see [Long presses](/notes/long-press).
