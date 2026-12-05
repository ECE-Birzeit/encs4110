---
title: "Macros and Hacks"
short: "Macros and hacks"
group: "Reference and tools"
order: 3
description: "C macros that save typing and bugs: #define names, bit and field helpers, wait-until-ready, masked GPIO addresses, and the classic macro mistakes."
outline: deep
---

# Macros and Hacks

Small C tricks that make lab code shorter and harder to get wrong. Put the macros at the top of `main.c`, under `#include "TM4C123.h"`, and use them anywhere below.

## Name every bit

`GPIOF->DATA |= 0x02;` tells the reader nothing. Give each pin and bit a name once, and use the name everywhere:

```c
#define RED   (1 << 1)                  // PF1
#define BLUE  (1 << 2)                  // PF2
#define GREEN (1 << 3)                  // PF3
#define LEDS  (RED | BLUE | GREEN)
#define SW1   (1 << 4)                  // PF4: pressed reads 0

GPIOF->DEN |= LEDS | SW1;
```

A `#define` costs nothing at run time: the compiler pastes the number in before building. Change a pin later and you change one line.

## Bit helpers

```c
#define BIT(n)            (1U << (n))
#define SET_BITS(r, m)    ((r) |=  (m))
#define CLR_BITS(r, m)    ((r) &= ~(m))
#define TOGGLE_BITS(r, m) ((r) ^=  (m))
#define IS_SET(r, m)      (((r) & (m)) != 0)
```

```c
SET_BITS(GPIOF->DIR, LEDS);             // LEDs out
CLR_BITS(GPIOF->DIR, SW1);              // SW1 in
if (!IS_SET(GPIOF->DATA, SW1))          // SW1 pressed (active low)
	TOGGLE_BITS(GPIOF->DATA, RED);
```

They're the patterns from the [Bit Operations Cheat Sheet](/notes/bit-operations), with the brackets already right. `BIT(n)` is the same as `(1 << n)`; the `U` keeps `BIT(31)` legal.

## Field helper

Some registers hold a small number in a group of bits, like `PCTL` with 4 bits per pin. Clear the field, then OR the value in:

```c
#define SET_FIELD(r, mask, shift, v) \
	((r) = ((r) & ~((mask) << (shift))) | ((v) << (shift)))

SET_FIELD(GPIOF->PCTL, 0xF, 8, 7);      // PF2's field (bits 11:8) = 7
```

`mask` is the field's width in ones: `0xF` for 4 bits, `0x3` for 2.

## Wait until ready

Turning on a peripheral's clock takes a few cycles, and touching its registers too early faults. Every peripheral has a "ready" register to wait on:

```c
#define WAIT_UNTIL(cond)  while (!(cond))

SYSCTL->RCGCGPIO |= (1 << 5);           // Clock to Port F
WAIT_UNTIL(SYSCTL->PRGPIO & (1 << 5));  // Port F ready
```

Use it for `PRGPIO`, `PRTIMER`, `PRADC`, `PRUART`, or a status flag like `ADC0->RIS`. It's the same loop as `while ((SYSCTL->PRGPIO & (1 << 5)) == 0);`, just easier to read.

## Show exactly one colour

`^=` and `|=` mix colours: red on plus green on is yellow. To show one colour, clear all LED bits and set the one you want in a single write:

```c
#define LED_SHOW(c)  (GPIOF->DATA = (GPIOF->DATA & ~LEDS) | (c))

LED_SHOW(GREEN);                        // Only green
LED_SHOW(RED | BLUE);                   // Purple
LED_SHOW(0);                            // All off
```

## Write a pin without read-modify-write

A GPIO port's `DATA` register appears at 256 addresses. Address bits 9:2 are a mask: a write changes only the pins whose bit is 1 in that mask, and a read returns 0 for the others. `GPIOF_BASE` (the port's address, `0x40025000`, defined in `TM4C123.h`) plus `(RED << 2)` is "Port F, PF1 only":

```c
#define GPIOF_PINS(m)  (*(volatile uint32_t *)(GPIOF_BASE + ((m) << 2)))

GPIOF_PINS(RED) = RED;                  // PF1 on, other pins untouched
GPIOF_PINS(RED) = 0;                    // PF1 off
GPIOF_PINS(LEDS) = BLUE;                // Only blue, in one write
if (GPIOF_PINS(SW1) == 0) { }           // SW1 pressed?
```

One store and no read, so an interrupt can't change another pin between your read and your write. For another port, use its own base: `GPIOA_BASE`, `GPIOB_BASE`, ...

## General helpers

```c
#define ARRAY_LEN(a)   (sizeof(a) / sizeof((a)[0]))
#define MIN(a, b)      ((a) < (b) ? (a) : (b))
#define MAX(a, b)      ((a) > (b) ? (a) : (b))
```

```c
const uint8_t steps[] = { RED, GREEN, BLUE, RED | GREEN };

for (int i = 0; i < ARRAY_LEN(steps); i++)   // Add a step: the loop follows
	LED_SHOW(steps[i]);

uint32_t raw = ADC0->SSFIFO3;               // Read the register once
uint32_t level = MIN(raw, 4000);            // Then clamp the variable
```

`ARRAY_LEN` only works on a real array, not on a pointer passed into a function.

## Macro mistakes

::: details Missing brackets
```c
#define LEDS  (1 << 1) | (1 << 2)         // Wrong
GPIOF->DATA &= ~LEDS;                     // Becomes (~(1 << 1)) | (1 << 2): clears PF1 only
#define LEDS  ((1 << 1) | (1 << 2))       // Right
```
A macro is pasted as text. Bracket the whole value, and every argument inside it, so the operators around it can't split it.
:::

::: details A semicolon after a #define
```c
#define RED  (1 << 1);                    // Wrong
if (GPIOF->DATA & RED) { }                // Becomes  & (1 << 1);)  : compile error
```
No `;` at the end of a `#define`. The semicolon goes where you use it.
:::

::: details An argument used twice
```c
uint32_t v = MIN(ADC0->SSFIFO3, 4000);    // Wrong: reads the FIFO twice
```
`MIN` pastes `a` in two places, so `ADC0->SSFIFO3` is read twice and the second read takes the next sample (or an empty FIFO). Read the register into a variable first, then pass the variable. The same goes for `i++` or a function call as an argument.
:::

::: details Two statements in one macro
```c
#define LED_ON_WAIT(c)  GPIOF->DATA |= (c); delay_ms(100)   // Wrong
if (pressed) LED_ON_WAIT(RED);            // The delay runs even when not pressed
```
Without braces, `if` only covers the first statement. Wrap multi-statement macros in `do { ... } while (0)`, or write a small function instead.
:::
