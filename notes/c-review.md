---
title: "C Review"
short: "C review"
group: "C Reference"
order: 1
description: "The C you need for the lab in one page: types, operators, if and switch, loops, functions, arrays, strings, pointers, structs, enums, const, static, volatile and header files."
outline: deep
---

# C Review

Everything from C that the experiments use, each with a short example. Keil compiles with Arm Compiler 6, which understands modern C (C11), so everything below builds as is.

## The shape of a program

```c
#include "TM4C123.h"                    // Register names: GPIOF->DATA, SYSCTL->RCGCGPIO, ...
#include <stdint.h>                     // uint8_t, uint32_t, ...

#define RED (1 << 1)                    // Constants and macros

uint32_t count = 0;                     // Global variable: seen by every function

void led_init(void);                    // Prototype: tells the compiler the function exists

int main(void)
{
	led_init();                         // Setup runs once
	while (1)                           // A microcontroller program never ends
	{
		count++;
	}
}

void led_init(void)
{
	// ...
}
```

- Every statement ends with `;`. Blocks go in `{ }`.
- `//` comments to the end of the line; `/* ... */` comments a block.
- C reads top to bottom: a function must be declared (its prototype, or the whole function) before the first call.

## Types

Use the fixed-size types from `<stdint.h>`, so you always know how many bits a variable has:

| Type | Bits | Range | Use for |
| --- | --- | --- | --- |
| `uint8_t` | 8 | 0 to 255 | Bytes, characters, small counters |
| `int8_t` | 8 | -128 to 127 | Small signed values |
| `uint16_t` | 16 | 0 to 65 535 | ADC readings (12 bits) |
| `uint32_t` | 32 | 0 to 4 294 967 295 | Registers, times, big counters |
| `int32_t` | 32 | about -2.1 to 2.1 billion | Signed maths, differences |
| `char` | 8 | a character | Text: `'A'`, `"Hello"` |
| `float` | 32 | about 7 digits, with fraction | Voltages, temperatures |
| `bool` | 8 | `true` or `false` | Flags; needs `#include <stdbool.h>` |

```c
uint32_t ticks = 0;
int32_t  error = -25;
float    volts = 3.3f;                  // f: a float constant, not a double
char     key   = 'A';                   // 0x41
bool     done  = false;
```

Number constants: `100` decimal, `0x64` hex, `'d'` the character code (also 100).

::: warning Overflow wraps around
`uint8_t n = 255; n++;` makes `n` 0, and `uint8_t n = 0; n--;` makes it 255. No error, no warning. Pick a type big enough for the value.
:::

## Operators

| Kind | Operators | Notes |
| --- | --- | --- |
| Arithmetic | `+ - * / %` | `/` on integers drops the fraction: `7 / 2` is 3. `%` is the remainder: `7 % 2` is 1. |
| Compare | `== != < > <= >=` | Give 1 (true) or 0 (false). |
| Logic | `&& \|\| !` | Whole values as true/false: 0 is false, anything else is true. |
| Bits | `& \| ^ ~ << >>` | See the [Bit Operations Cheat Sheet](/notes/bit-operations). |
| Assign | `= += -= *= /= \|= &= ^=` | `x += 5` is `x = x + 5`. |
| Step | `++ --` | `i++` adds 1. |

```c
uint32_t ms  = 1500;
uint32_t sec = ms / 1000;               // 1
uint32_t rem = ms % 1000;               // 500
float    v   = raw * 3.3f / 4095;       // ADC reading to volts: one float makes it float maths
uint8_t  b   = (uint8_t)value;          // Cast: keep the low 8 bits
```

## if and else

```c
if (temp > 30)
{
	led_set(RED);
}
else if (temp > 20)
{
	led_set(GREEN);
}
else
{
	led_set(BLUE);
}
```

- Only the first true branch runs.
- Braces are optional for a single statement, but always using them avoids the classic bug of adding a second line that isn't inside the `if`.
- A short choice between two values fits in one line: `delay = fast ? 100 : 500;`.

## switch

When one value picks between several fixed cases, `switch` is clearer than a chain of `else if`:

```c
switch (key)
{
	case '1':
		led_set(RED);
		break;
	case '2':
		led_set(GREEN);
		break;
	case 'r':
	case 'R':                           // Two cases, same code
		led_set(0);
		break;
	default:                            // None of the above
		led_set(BLUE);
		break;
}
```

- `break` leaves the `switch`. **Without it, the code runs on into the next case.** Leave it out only on purpose, like `'r'` above.
- Cases must be constants (numbers, characters, `#define`s, `enum` names), not variables or ranges.
- Always add a `default`.

## Loops

```c
for (int i = 0; i < 10; i++)            // Start; keep going while true; after each round
{
	// Runs 10 times, i = 0 to 9
}

while ((SYSCTL->PRGPIO & (1 << 5)) == 0)   // Checks first: may run 0 times
{
}

do                                      // Checks after: runs at least once
{
	c = UART0_ReadChar();
} while (c != '\r');

while (1)                               // Forever: the main loop
{
}
```

- `break` leaves the loop now; `continue` skips to the next round.
- A loop with an empty body can end with `;` directly: `while ((SYSCTL->PRGPIO & (1 << 5)) == 0);`. Be careful not to do that by accident after a `for` or `if`, see [Common mistakes](#common-mistakes).

## Functions

```c
uint32_t average(uint32_t a, uint32_t b)    // Returns a uint32_t, takes two
{
	return (a + b) / 2;
}

void led_set(uint8_t colour)                // void: returns nothing
{
	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colour;   // Only this colour on
}

uint32_t m = average(10, 20);               // 15
led_set(RED);
```

- Parameters are **copies**: changing `a` inside `average` doesn't change the caller's variable. To change the caller's variable, pass a pointer (below).
- One job per function, with a name that says it: `UART0_Init`, `ADC0_Read`, `LCD_Print`.
- Interrupt handlers are functions too, with fixed names and no parameters: `void GPIOF_Handler(void)`.

## Arrays

```c
uint8_t  pattern[4] = { RED, GREEN, BLUE, 0 };     // 4 bytes
uint16_t samples[32];                              // 32 readings, not set yet

pattern[0] = BLUE;                                 // The first element is [0]
uint8_t last = pattern[3];                         // The last is [size - 1]

for (int i = 0; i < 32; i++)
	samples[i] = 0;
```

- Indexes start at 0, so `pattern[4]` doesn't exist. **C doesn't check**: writing past the end silently overwrites other variables.
- `const` lookup tables stay in flash and save RAM:

```c
const uint8_t seg[10] = { 0x3F, 0x06, 0x5B, 0x4F, 0x66,    // 7-segment codes for 0 to 9
                          0x6D, 0x7D, 0x07, 0x7F, 0x6F };
GPIOB->DATA = seg[digit];
```

## Strings

A string is an array of `char` ending with a 0 byte (`'\0'`), which marks the end:

```c
char name[] = "Tiva";                   // 5 bytes: 'T' 'i' 'v' 'a' '\0'

void print(const char *s)
{
	while (*s != '\0')                  // Until the end marker
	{
		UART0_WriteChar(*s);
		s++;                            // Next character
	}
}
```

To put a number into text, use `snprintf` from `<stdio.h>`:

```c
#include <stdio.h>

char line[17];                                  // 16 LCD characters + '\0'
snprintf(line, sizeof line, "T=%d C", temp);    // "T=25 C"
LCD_Print(line);
```

| Format | Prints | Example |
| --- | --- | --- |
| `%d` | signed integer | `-12` |
| `%u` | unsigned integer | `4095` |
| `%x` / `%X` | hex | `3ff` / `3FF` |
| `%c` | one character | `A` |
| `%s` | a string | `Hello` |
| `%5d` | padded to 5 characters | `   42` |
| `%04d` | padded with zeros | `0042` |

`%f` works too, but pulls in a lot of code. For one decimal place, print whole numbers: `snprintf(line, sizeof line, "%d.%d V", mv / 1000, (mv % 1000) / 100);`.

Compare strings with `strcmp(a, b) == 0` from `<string.h>`, never with `==`. The rest of `<string.h>`, `<math.h>` and the other headers are in [The C Standard Library](./c-library).

## Pointers

A pointer holds an address. `&x` is "the address of x", and `*p` is "the thing at address p":

```c
uint32_t x = 5;
uint32_t *p = &x;                       // p points to x
*p = 10;                                // x is now 10
```

The main use is letting a function change the caller's variables, or return more than one value:

```c
void read_both(uint16_t *a, uint16_t *b)
{
	*a = ADC0->SSFIFO2;
	*b = ADC0->SSFIFO2;
}

uint16_t x, y;
read_both(&x, &y);                      // Pass the addresses
```

- An array's name is the address of its first element, so passing an array to a function passes a pointer. The function doesn't know the size: pass it as another parameter.
- Registers are just memory addresses. `GPIOF->DATA` is "the `DATA` field of the struct at address `GPIOF_BASE`", which is why the header can give every register a name.

More on pointers, including passing a struct or a port's registers to one function instead of repeating the code, is in [Pointers](./pointers).

## Structs

A struct groups related variables under one name:

```c
typedef struct
{
	uint8_t  pin;                       // Bit mask of the button
	uint8_t  stable;                    // Last debounced state
	uint32_t pressed_at;                // Time of the last press
} Button;

Button sw1 = { .pin = (1 << 4), .stable = 1, .pressed_at = 0 };
Button sw2 = { (1 << 0), 1, 0 };        // Same, in field order

sw1.pressed_at = ms;                    // . for a struct variable
```

With a pointer to a struct, use `->`:

```c
void button_update(Button *b)
{
	uint8_t now = (GPIOF->DATA & b->pin) != 0;   // b->pin is (*b).pin
	if (now != b->stable)
		b->stable = now;
}

button_update(&sw1);
```

An array of structs handles several of the same thing with one loop: `Button buttons[2]; ... for (...) button_update(&buttons[i]);`.

That's exactly how the header works: `GPIOF` is a pointer to a struct whose fields are the port's registers, so `GPIOF->DATA` is a field access through a pointer.

## enum and state machines

An `enum` gives names to a set of values. Combined with `switch`, it's how you write a state machine:

```c
typedef enum { IDLE, RUNNING, PAUSED } State;

State state = IDLE;

while (1)
{
	switch (state)
	{
		case IDLE:
			if (sw1_pressed()) state = RUNNING;
			break;
		case RUNNING:
			blink();
			if (sw1_pressed()) state = PAUSED;
			break;
		case PAUSED:
			if (sw1_pressed()) state = RUNNING;
			break;
	}
}
```

`IDLE` is 0, `RUNNING` 1, `PAUSED` 2, but you never need the numbers. The [Reaction Game](/training/reaction-game) training assignment is built this way.

## const, static, volatile

| Keyword | Meaning | Example |
| --- | --- | --- |
| `const` | Can't be changed after it's set; tables go to flash. | `const uint8_t seg[10] = {...};` |
| `static` inside a function | Keeps its value between calls (set once, not every call). | `static uint32_t calls = 0; calls++;` |
| `static` outside functions | Private to this `.c` file. | `static uint8_t lcd_row;` |
| `volatile` | May change behind the compiler's back: always read it from memory. | `volatile uint32_t ms;` |

`volatile` is the one that bites. A variable changed in an interrupt handler and read in `main` must be `volatile`, or the compiler may read it once and never again: `while (ms < 1000);` then waits forever. Register definitions in the header are already `volatile`. More in [Interrupts done right](/notes/interrupts).

## Header files

Bigger programs split into files: `lcd.c` holds the code, `lcd.h` the prototypes that other files need. The full how-to, with `extern`, `static` and the Keil steps, is in [Splitting Code into Files](./multiple-files).

```c
// lcd.h
#ifndef LCD_H                           // Include guard: skip if already included
#define LCD_H

#include <stdint.h>

void LCD_Init(void);
void LCD_Print(char *str);

#endif
```

```c
// main.c
#include "lcd.h"                        // "": your own file. <>: a library header
```

- Add both `.c` files to the Keil project; `#include` only brings in the declarations.
- Share a global variable between files by defining it in one `.c` (`uint32_t ms;`) and declaring it in the `.h` (`extern volatile uint32_t ms;`).

## Common mistakes

::: details `=` instead of `==`
```c
if (state = RUNNING)                    // Wrong: sets state, and is always true
if (state == RUNNING)                   // Right
```
:::

::: details A `;` after `if`, `for` or `while`
```c
for (int i = 0; i < 10; i++);           // Wrong: the loop body is the empty ;
	toggle();                           // Runs once, after the loop
```
:::

::: details Forgetting `break` in a `switch`
Each case runs on into the next until a `break`. If pressing `'1'` also does what `'2'` does, look for a missing `break`.
:::

::: details Integer division
```c
float v = raw / 4095 * 3.3f;            // Wrong: raw / 4095 is 0 for every raw < 4095
float v = raw * 3.3f / 4095;            // Right: float maths from the start
```
:::

::: details Uninitialised local variables
A variable inside a function starts with whatever was in memory, not 0. `uint32_t sum; sum += x;` gives garbage. Write `uint32_t sum = 0;`. (Globals and `static` variables do start at 0.)
:::

::: details Array index past the end
`uint8_t a[4]; a[4] = 1;` compiles and silently overwrites the next variable in memory. Loops over an array use `i < size`, never `i <= size`.
:::
