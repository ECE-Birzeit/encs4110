---
title: "State Machines"
short: "State machines"
group: "Programming patterns"
order: 5
description: "Design a program as states and the events that move between them: draw the diagram first, then turn every circle into a case and every arrow into an if. With timing, and inside interrupt handlers."
outline: deep
---

# State Machines

Once a program does more than one thing, the same button press has to mean different things at different times: "start" while idle, "stop" while running. Piling up flags (`running`, `paused`, `was_pressed`, ...) quickly turns into code nobody can follow. A **state machine** keeps it simple: the program is always in exactly one **state**, and **events** move it from one state to another.

The [Experiment 6](/experiments/exp6-gpio-interrupts) vending machine, the [Experiment 7](/experiments/exp7-timers) reaction game, and most training assignments are state machines.

## Draw it first

Before any code, draw the diagram:

- **A circle per state**: something the program *is doing* or *waiting for*, which you could see on the board ("green on", "blinking", "waiting for a coin").
- **An arrow per event** that changes the state: a button press, a time running out, a value crossing a limit.
- **On each arrow, the action**: what to do once, at the moment of the change (turn an LED on, note the time, start a timer).
- **A loop arrow** for an event that does something but stays in the same state.

The example on this page is a lamp. SW1 steps through three modes: off, green on, and blue blinking. Green turns itself off after 10 seconds without a press.

![State diagram of the lamp. OFF, LED off: SW1 turns green on, notes the time, and goes to ON. ON, green: SW1 turns green off and goes to BLINK; after 10 seconds with no press it turns green off and goes back to OFF. BLINK: blue toggles every 250 ms and stays in BLINK; SW1 turns blue off and goes to OFF.](/images/notes/lamp-states.svg)

Then check it, state by state: **for every event, what happens here?** If SW1 is pressed in BLINK, where does it go? If the answer is "nothing", fine, but decide it on paper, not by accident in the code.

The same diagram as a table, which is handy for checking that nothing is missing:

| State | SW1 pressed | 10 s since ON started | 250 ms since last toggle |
| --- | --- | --- | --- |
| OFF | green on, note the time; go to ON | (ignored) | (ignored) |
| ON | green off; go to BLINK | green off; go to OFF | (ignored) |
| BLINK | blue off; go to OFF | (ignored) | toggle blue; stay |

## From the diagram to code

The translation is mechanical:

| Diagram | Code |
| --- | --- |
| The set of circles | an `enum` |
| Which circle you're in | one variable of that type |
| A circle | a `case` in a `switch` |
| An arrow leaving it | an `if` inside that `case` |
| The action on the arrow | the statements in that `if` |
| Where the arrow goes | `state = ...;` |

### The states

<<< @/snippets/notes/lamp.c#states{c}

### The events

An event is something you can check quickly and that is true **once**: "SW1 was just pressed", not "SW1 is down" (that would be true for hundreds of loops in a row). Here SysTick keeps a millisecond clock, and `sw1_pressed()` returns 1 only on the loop where the button goes from up to down:

<<< @/snippets/notes/lamp.c#events{c}

Timed events use the elapsed-time check from [Non-blocking timing](/notes/non-blocking-timing): `now - on_since >= 10000`.

### The machine

<<< @/snippets/notes/lamp.c#main{c}

- **Read each event once, at the top of the loop.** If `sw1_pressed()` were called inside every `case`, a press could be used up by one call and missed by the next.
- **Every `case` ends with `break`.** Without it, OFF would run straight into ON's code.
- **An action happens on the arrow, not in the state.** `GPIOF->DATA |= GREEN` runs once, when the state changes, not on every loop while in ON.
- **Nothing waits.** No `delay_ms` and no `while` for a button inside a state: each loop checks the events and moves on, so the program reacts within a millisecond in every state.
- Adding a state is a new name in the `enum` and a new `case`. Adding an arrow is a new `if`.

The whole program in one piece:

::: details Full program
<<< @/snippets/notes/lamp.c#full{c}
:::

## State machines in interrupt handlers

When the events are interrupts, the `switch` goes in the handler instead of the main loop. Each handler asks "what state are we in?" and decides what its event means there:

```c
volatile State state = IDLE;            // volatile: changed in handlers

void GPIOF_Handler(void)
{
	GPIOF->ICR = SW1;

	switch (state)
	{
		case IDLE:                      // SW1 means "start" here
			TIMER1->CTL |= (1 << 0);
			state = RUNNING;
			break;
		case RUNNING:                   // and "stop" here
			TIMER1->CTL &= ~(1 << 0);
			state = IDLE;
			break;
	}
}

void TIMER1A_Handler(void)
{
	TIMER1->ICR = (1 << 0);
	if (state == RUNNING)               // Only an event in this state
	{
		// ...
	}
}
```

- The state variable must be **`volatile`** when handlers change it and `main` (or another handler) reads it.
- A handler can ignore its event in states where it doesn't matter: just don't write a `case` for them, or add a `default: break;`.
- Keep each `case` short: set the outputs, start or stop a timer, change the state. Longer work goes in `main`, triggered by the state.

## Common mistakes

::: details Using "is pressed" instead of "was just pressed"
```c
case OFF:
	if ((GPIOF->DATA & SW1) == 0) state = ON;      // Wrong
```
The button stays down for many loops, so OFF goes to ON, ON goes to BLINK, BLINK goes to OFF, all in one press. Events must be edges: true once per press.
:::

::: details Doing the action in the state instead of on the arrow
```c
case ON:
	GPIOF->DATA |= GREEN;
	on_since = ms;                                  // Wrong: reset on every loop
	if (ms - on_since >= 10000) ...                 // Never true
```
Anything that should happen once goes where the state changes, in the `if` of the arrow leading into the state.
:::

::: details Waiting inside a state
```c
case ON:
	delay_ms(10000);                                // Wrong
	state = OFF;
```
For those 10 seconds SW1 does nothing, and every other job in the loop stops. Note the time on the way in and check `now - on_since` on every loop instead.
:::

::: details States that are really flags
If you find yourself writing `case RUNNING: if (paused) ...`, then `paused` is a hidden state. Make PAUSED its own state with its own arrows: the diagram and the code stay one-to-one.
:::
