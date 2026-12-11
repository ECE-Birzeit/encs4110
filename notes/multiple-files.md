---
title: "Splitting Code into Files"
short: "Splitting into files"
group: "C Reference"
order: 5
description: "Move a driver out of main.c into its own .c and .h pair, add it to the Keil project, share variables with extern, hide helpers with static, and fix the linker errors that come with it."
outline: deep
---

# Splitting Code into Files

[Experiment 8](/experiments/exp8-lcd) and [Experiment 10](/experiments/exp10-uart) already hand you drivers in their own files: `lcd.c` with `lcd.h`, `uart.c` with `uart.h`. This page shows how to make your own, so `main.c` holds the program and not every register write.

## The pair: `.h` and `.c`

| File | Holds | Read by |
| --- | --- | --- |
| `leds.h` | **What** the module offers: prototypes, `#define`s, `extern` variables | Every file that uses the module, through `#include` |
| `leds.c` | **How** it works: the function bodies, the variables, private helpers | The compiler, once |

### `leds.h`

```c
#ifndef LEDS_H                                  // Include guard: skip if already included
#define LEDS_H

#include <stdint.h>

#define RED    (1 << 1)
#define BLUE   (1 << 2)
#define GREEN  (1 << 3)

void LEDs_Init(void);
void LEDs_Show(uint32_t colour);                // Exactly this colour, others off

extern volatile uint32_t led_changes;           // Defined in leds.c, readable everywhere

#endif
```

### `leds.c`

```c
#include "TM4C123.h"
#include "leds.h"                               // Its own header first: the compiler checks they match

volatile uint32_t led_changes = 0;              // The one real definition

static uint32_t last = 0;                       // static: private to this file

void LEDs_Init(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);               // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->DIR |= RED | BLUE | GREEN;
	GPIOF->DEN |= RED | BLUE | GREEN;
}

void LEDs_Show(uint32_t colour)
{
	GPIOF->DATA = (GPIOF->DATA & ~(RED | BLUE | GREEN)) | colour;
	if (colour != last)
		led_changes++;
	last = colour;
}
```

### `main.c`

```c
#include "TM4C123.h"
#include "leds.h"

int main(void)
{
	LEDs_Init();
	LEDs_Show(GREEN);

	while (1)
	{
	}
}
```

`main.c` never sees `GPIOF`: change the pins once in `leds.c`, and every caller still works.

## Adding the files in Keil

1. Save `leds.c` and `leds.h` in the project folder, next to `main.c`.
2. In the Project panel, right-click **Source Group 1** → **Add Existing Files to Group 'Source Group 1'…**, and pick **`leds.c`**. To make a new file instead, use **Add New Item…** as in [the project setup](/setup/tiva-project).
3. The `.h` file does **not** need adding: `#include "leds.h"` finds it in the project folder.
4. Build. Every `.c` in the group is compiled, then the linker joins them.

## Sharing a variable: `extern`

A variable must be **defined** in exactly one `.c` file. Other files learn about it from an `extern` **declaration** in the header:

| Where | Write | Means |
| --- | --- | --- |
| `leds.c` | `volatile uint32_t led_changes = 0;` | Make the variable here |
| `leds.h` | `extern volatile uint32_t led_changes;` | It exists somewhere: let me use it |

Never put the definition (without `extern`) in the header: every `.c` that includes it would make its own copy, and the linker reports the name as defined twice.

Prefer functions to shared variables where you can: `LEDs_Changes()` returning the count lets only `leds.c` change it.

## Hiding a helper: `static`

`static` in front of a function or a variable **outside** any function makes it private to its file. Two files can then each have a `static` helper called `update` without clashing, and nothing outside can change a `static` variable by mistake.

(Inside a function, `static` means something else: the variable keeps its value between calls. See [C Review](./c-review#const-static-volatile).)

## Interrupt handlers

A handler can live in any `.c` file of the project: the startup file finds it by name. Put it in the module it belongs to: `UART0_Handler` in `uart.c`, `GPIOF_Handler` with the button code. Just don't define the same handler in two files.

## What goes where

| Thing | `.h` | `.c` |
| --- | --- | --- |
| Prototypes other files call | Yes | |
| Function bodies | | Yes |
| `#define` names other files use | Yes | |
| `#define` names only this file uses | | Yes |
| Shared variable | `extern` declaration | The definition |
| Private helpers and variables | | `static` |
| `#include "TM4C123.h"` | Only if the header itself uses register names | Yes |

## Linker and compiler errors

| Error | Cause | Fix |
| --- | --- | --- |
| `L6218E: Undefined symbol LEDs_Init (referred from main.o)` | The function is declared but its `.c` isn't in the project | Add `leds.c` to Source Group 1 |
| `L6200E: Symbol led_changes multiply defined (by leds.o and main.o)` | A variable is defined in the header, or in two `.c` files | Define it in one `.c`; `extern` in the header |
| `L6200E: Symbol main multiply defined` | Two files each have a `main` | One `main` per project |
| `'leds.h' file not found` | The header isn't in the project folder, or the name differs | Check the folder and the spelling |
| `implicit declaration of function 'LEDs_Show'` | The `#include` is missing | Include the header in every file that calls it |
| `redefinition of 'struct ...'` or of a `typedef` | The header has no include guard and was included twice | Add the `#ifndef` / `#define` / `#endif` lines |
