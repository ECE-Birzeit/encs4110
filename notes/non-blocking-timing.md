---
title: "Non-Blocking Timing"
short: "Non-blocking timing"
group: "Programming Patterns"
order: 4
description: "Do several timed things at once without delay loops: a 1 ms SysTick clock, the elapsed-time check, and why it still works when the counter wraps."
outline: deep
---

# Non-Blocking Timing

A delay loop does nothing for its whole length. Blink an LED with `delay_ms(500)` and the program can't do anything else for those 500 ms: a button pressed meanwhile is missed, and a second LED on a different rhythm is impossible. Bigger programs never wait. They keep a clock and, every time round the main loop, check whether it's time to do each thing.

## A millisecond clock

SysTick interrupts every millisecond and counts, like Arduino's `millis()`:

<<< @/snippets/notes/timing.c#clock{c}

Start it once in `main` with `SysTick_Config(SystemCoreClock / 1000);`. From then on `ms` counts by itself, whatever the program is doing.

## The elapsed-time check

Each timed job keeps the time it last ran and checks how long ago that was:

```c
if (now - last >= 500)          // 500 ms or more since last time
{
	last += 500;                // Next deadline: exactly 500 ms after the last one
	GPIOF->DATA ^= (1 << 1);
}
```

- **`now - last`** is the time since the job last ran. The check costs a microsecond, so the loop can run thousands of checks a second.
- **`last += 500`** keeps a steady rhythm: if the loop was late by a few milliseconds, the next deadline isn't pushed back. `last = now` is fine when the exact rhythm doesn't matter.
- **Always subtract, never compare times directly.** `ms` is unsigned and wraps to 0 after 2^32 ms, about 49.7 days. Unsigned subtraction still gives the right difference across the wrap; `if (now >= last + 500)` breaks there.

## Several jobs at once

Four jobs in one loop, none of them waiting for another: red blinks every 500 ms, blue every 300 ms, SW1 is checked every 10 ms, and a press lights green for 2 seconds:

<<< @/snippets/notes/timing.c#main{c}

- Each job has its own `last_...` variable and its own period.
- **A timeout** (task 4) stores a deadline instead of a start time. `(int32_t)(green_until - now) > 0` means "the deadline is still ahead", and it's also correct across the wrap.
- Adding a job is one more `if` block. Nothing else changes.

## When the loop has more to do

The same pattern scales up with a **state machine**: a variable that says what the program is doing now (`WAITING`, `RUNNING`, ...), and in each state the loop checks the events that matter there, including elapsed times. Each check is quick, so the program reacts to buttons and timers within a millisecond, whatever state it's in.

::: tip Rules of thumb
- One SysTick clock for the whole program. Don't start and stop SysTick for delays.
- No `delay_ms()` inside the main loop of a program that does more than one thing, and never inside a handler ([Interrupts done right](/notes/interrupts)).
- Short, precise periods (PWM, sampling) belong to hardware timers; the elapsed-time check is for things measured in milliseconds.
:::
