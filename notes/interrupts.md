---
title: "Interrupts Done Right"
short: "Interrupts done right"
group: "Programming patterns"
order: 3
description: "The rules that keep interrupt-driven programs working: handler names, clearing flags, priorities, short handlers, volatile, and shared variables."
outline: deep
---

# Interrupts Done Right

Most interrupt bugs on the TM4C123 come from a handful of rules. Each one below is a symptom you'll meet in the lab, the reason, and the fix.

## The checklist for every interrupt

Every peripheral interrupt needs all four, and missing any one of them looks the same: nothing happens.

1. **Unmask it in the peripheral:** `GPIOF->IM`, `TIMER1->IMR`, `ADC0->IM`, `QEI1->INTEN`, ...
2. **Enable it in the NVIC:** `NVIC_EnableIRQ(TIMER1A_IRQn);` or the matching `NVIC->ISER` bit. SysTick is the exception: `SysTick_Config` enables it in `SysTick->CTRL`.
3. **Name the handler exactly:** `GPIOF_Handler`, `TIMER1A_Handler`, `SysTick_Handler`. A misspelled handler is just an unused function, and the interrupt runs `Default_Handler`, an endless loop: the program seems to freeze.
4. **Clear the flag in the handler:** write 1 to its bit in `ICR` (or `ISC`). An uncleared flag starts the handler again the moment it returns, forever.

## Clear flags with `=`, not `|=`

```c
GPIOF->ICR = (1 << 4);          // Right: clears PF4's flag, nothing else
GPIOF->ICR |= (1 << 4);         // Wrong idea: reads ICR first
```

`ICR` is **write-1-to-clear**: a 1 clears that flag and a 0 does nothing, so a plain write touches only the bits you name. `|=` reads the register first and writes back what it read along with your bit: pointless at best, and on a register that reads back its pending flags, it clears every one of them. Write, don't OR.

## Priorities: who can interrupt whom

- The TM4C123 has 3 priority bits: **0 is the highest**, **7 the lowest**.
- Peripheral interrupts (GPIO, timers, ADC, ...) start at **0**. `SysTick_Config` sets SysTick to **7**.
- A running handler is interrupted only by a **strictly higher** priority (a smaller number). Same or lower waits until it returns. `main` can be interrupted by any of them.
- `NVIC_SetPriority(irq, n)` changes one: `NVIC_SetPriority(SysTick_IRQn, 0);`.

What that means in practice:

- **Handlers at the same priority never interrupt each other.** Two of them can share a register or variable safely. That's how [Debouncing with SysTick](/notes/debouncing) handles several buttons.
- **Inside any other handler, SysTick can't run**, so a millisecond counter stops. A `delay_ms()` that waits for it never ends there.

## Keep handlers short

A handler should note what happened and leave: set a flag, change a count, write a register. While it runs, everything at its priority or below waits, including SysTick's clock.

Slow work goes in `main`, driven by a flag:

```c
volatile uint32_t changed;      // Set by the handler, cleared by main

void GPIOF_Handler(void)
{
	GPIOF->ICR = (1 << 4);
	count++;
	changed = 1;                // Just note it
}

// In main's loop:
if (changed)
{
	changed = 0;
	LCD_SetCursor(1, 0);        // The slow part, where delays are fine
	LCD_PrintNumber(count);
}
```

No delay loops, no LCD or UART output, no waiting for another peripheral inside a handler.

## `volatile` for shared variables

A variable that a handler changes and `main` reads (or the other way round) must be `volatile`:

```c
volatile uint32_t ms;
```

Without it, the compiler may keep `ms` in a register inside a loop like `while (ms - start < n);` and never read memory again: the loop never ends, even though the handler keeps counting. `volatile` makes every read go to memory.

## Shared variables bigger than one access

Reading or writing one 32-bit variable is a single instruction, so a handler can't split it. Two related variables, or a read-modify-write like `count++` in `main`, can be split:

```c
__disable_irq();                // No interrupts from here...
total += sample;
samples++;
__enable_irq();                 // ...to here
```

Keep the section as short as possible: interrupts that arrive meanwhile wait.

## Symptoms and causes

| Symptom | Likely cause |
| --- | --- |
| Handler never runs | Not unmasked in the peripheral, not enabled in the NVIC, or the name is misspelled. |
| Program freezes at the first interrupt | The flag isn't cleared, or the name is misspelled and `Default_Handler` loops. |
| Freezes inside `delay_ms()` | Called from a handler: SysTick can't run there. |
| A value in `main` never changes | The variable isn't `volatile`. |
| Rare wrong values or missed presses | Two handlers at different priorities change the same register or variable: give them the same priority, or use a critical section. |
