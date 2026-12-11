---
title: "The C Standard Library"
short: "C library"
group: "C Reference"
order: 4
description: "What the standard C headers give you on the Tiva: string.h, ctype.h, stdlib.h, math.h and stdio.h, the functions worth knowing in each, and what they cost in a 32 KB program."
outline: deep
---

# The C Standard Library

Printable version: [PDF](/notes/encs4110_c-library.pdf), without the quiz.

Keil ships the standard C library, so the functions you know from a PC program work on the Tiva too: include the header and call them. There is no screen and no files, so anything that prints, reads or opens (`printf`, `scanf`, `fopen`) has nowhere to go. Everything else works.

| Header | Gives you | Use it for |
| --- | --- | --- |
| `<stdint.h>` | `uint8_t`, `uint32_t`, `int16_t`, ... | Every program: types with a known size |
| `<stdbool.h>` | `bool`, `true`, `false` | Flags |
| `<string.h>` | `strlen`, `strcmp`, `memset`, `memcpy`, ... | Text and arrays |
| `<ctype.h>` | `isdigit`, `toupper`, ... | Checking characters typed in PuTTY |
| `<stdlib.h>` | `abs`, `atoi`, `strtol`, `rand`, ... | Text to numbers, random numbers |
| `<math.h>` | `sqrtf`, `sinf`, `fabsf`, `roundf`, ... | Real-number maths |
| `<stdio.h>` | `snprintf` | Numbers into text: see [Printing Numbers](./printing-numbers) |

Each function below is shown with its **prototype**, the line from the header that says what it takes and what it gives back:

```c
long strtol(const char *s, char **end, int base);
```

Read it left to right: it **returns** a `long`, it's **called** `strtol`, and the brackets list the three **parameters** you pass, in order, each with its type and a name: `s`, `end` and `base`.

Three types show up again and again:

| Type in the prototype | Means | You pass |
| --- | --- | --- |
| `const char *` | A string the function only reads | `"red"`, or a `char` array like `cmd` |
| `void *` / `const void *` | Any array, of any type | `buf`, `values`, `&x` |
| `size_t` | A count of bytes, unsigned (32 bits on the Tiva) | `16`, `sizeof buf` |

## `<string.h>`: text and arrays

A string is a `char` array ending in `'\0'` (see [C Review](./c-review#strings)). These functions do the loops for you.

### `strlen`: how long

```c
size_t strlen(const char *s);
```

- `s`: the string.
- **Returns** the number of characters before the `'\0'`. `strlen("ON")` is 2, while `sizeof "ON"` is 3.

### `strcmp` and `strncmp`: are two strings equal

```c
int strcmp(const char *a, const char *b);
int strncmp(const char *a, const char *b, size_t n);
```

- `a`, `b`: the two strings to compare.
- `n` (`strncmp` only): compare at most the first `n` characters. `strncmp(cmd, "blink", 5)` asks "does `cmd` **start with** `blink`?".
- **Returns 0 when they're equal**, a negative number if `a` comes first in alphabetical (ASCII) order, a positive one if `b` does. So the test is always `== 0`: `if (strcmp(cmd, "on"))` without it means "if **not** equal".

### `strchr`: find a character

```c
char *strchr(const char *s, int c);
```

- `s`: the string to search.
- `c`: the character to look for, like `'r'` or a key read from UART.
- **Returns** a pointer to the first `c` in `s`, or `NULL` if it isn't there. Often used only as yes/no: `if (strchr("rgb", key))` is true when `key` is `r`, `g` or `b`.

### `memset`: fill an array

```c
void *memset(void *dst, int value, size_t n);
```

- `dst`: the array to fill.
- `value`: the byte to write into every byte, `0` to `255` (or a character like `' '`).
- `n`: how many **bytes**. Use `sizeof dst_array` to fill all of it.
- **Returns** `dst` again, which you can ignore.

### `memcpy`: copy an array

```c
void *memcpy(void *dst, const void *src, size_t n);
```

- `dst`: where to copy to. It must have room for `n` bytes.
- `src`: where to copy from. Note the order: destination first, like `dst = src`.
- `n`: how many **bytes**, not elements: `sizeof pattern` for a whole array.
- **Returns** `dst`, which you can ignore.

A command line over UART is the usual place for them:

```c
#include <string.h>

char cmd[16];                           // Filled by the UART handler, ends with '\0'

if (strcmp(cmd, "red") == 0)            // Exactly "red"
	LED_SHOW(RED);
else if (strncmp(cmd, "blink", 5) == 0) // Starts with "blink": "blink", "blink 3", ...
	blink_mode = 1;
```

- **`==` compares addresses, not text.** `cmd == "red"` is always false; use `strcmp`.
- `memset` fills **bytes**, so it's for clearing (`memset(counts, 0, sizeof counts)`) or `char` arrays. `memset(values, 1, sizeof values)` on a `uint32_t` array makes every element `0x01010101`, not 1.
- To copy a string into an array, use `snprintf(dst, sizeof dst, "%s", src)`: it never writes past the end. `strcpy` doesn't check, and `strncpy` can leave the array without a `'\0'`.

## `<ctype.h>`: what kind of character

They all have the same shape:

```c
int isdigit(int c);
int toupper(int c);
```

- `c`: **one character**, like `'7'` or a key read from UART (the parameter is `int`, but a `char` goes in as is).
- The `is...` functions **return** nonzero (true) if `c` is that kind of character, 0 (false) if not. Use them directly in an `if`.
- `toupper` and `tolower` **return** the character in the other case, or `c` unchanged if it isn't a letter. They don't change `c` itself: write `key = toupper(key);`.

| Function | True for / returns | Example |
| --- | --- | --- |
| `isdigit(c)` | `'0'`–`'9'` | `if (isdigit(key)) speed = key - '0';` |
| `isalpha(c)` | `'a'`–`'z'`, `'A'`–`'Z'` | |
| `isxdigit(c)` | `'0'`–`'9'`, `'a'`–`'f'`, `'A'`–`'F'` | Hex input |
| `isspace(c)` | space, `'\t'`, `'\r'`, `'\n'` | Skipping blanks |
| `toupper(c)` / `tolower(c)` | The other case | `switch (toupper(key))` |

`toupper` makes a menu accept both `r` and `R` with one `case`:

```c
#include <ctype.h>

switch (toupper(UART0_ReadChar()))
{
	case 'R': LED_SHOW(RED);   break;
	case 'G': LED_SHOW(GREEN); break;
	case 'B': LED_SHOW(BLUE);  break;
}
```

## `<stdlib.h>`: numbers and randomness

### `abs`

```c
int abs(int x);
```

- `x`: a signed whole number.
- **Returns** `x` without its sign: `abs(-7)` and `abs(7)` are both 7. For a `float`, use `fabsf` from `<math.h>`.

Useful for "how far apart", like a potentiometer that must move more than a margin before you react:

```c
#include <stdlib.h>

if (abs((int)raw - (int)last) > 40)     // Ignore ADC noise smaller than 40 steps
{
	last = raw;
	update_display(raw);
}
```

Cast to `int` first: `raw - last` with two `uint32_t` values is never negative, it wraps to a huge number. More ways to steady a reading are in [Noisy ADC Readings](./adc-noise).

### Text to a number: `atoi` and `strtol`

```c
int  atoi(const char *s);
long strtol(const char *s, char **end, int base);
```

`atoi`:

- `s`: the text, like `"250"`. Spaces before the number and a `+` or `-` sign are allowed; reading stops at the first character that isn't a digit.
- **Returns** the number, or **0** if there wasn't one. You can't tell `"0"` from `"abc"`.

`strtol` does the same and also tells you where it stopped:

- `s`: the text, as for `atoi`.
- `end`: the **address** of a `char *` variable (`&end`). `strtol` sets that variable to point at the first character it didn't use. If it still equals `s`, there was no number. Pass `NULL` if you don't need it.
- `base`: the number system. `10` for decimal, `16` for hex (`"FF"` gives 255, and a leading `0x` is allowed), `2` for binary. `0` lets the text decide: `"0x1F"` is hex, `"17"` decimal.
- **Returns** the number as a `long` (32 bits on the Tiva, the same as `int`).

```c
int n = atoi("250");                    // 250
int m = atoi("abc");                    // 0: atoi can't tell you it failed

char *end;
long v = strtol(cmd + 6, &end, 10);     // "delay 250": the number after "delay "
if (end == cmd + 6)                     // end didn't move: there was no number
	UART0_WriteString("bad number\r\n");
```

`end` also lets you read several numbers from one line: start the next `strtol` from where the last one stopped.

```c
char *p = "12 34";
long a = strtol(p, &p, 10);             // 12, and p now points at " 34"
long b = strtol(p, &p, 10);             // 34
```

### Random numbers: `rand` and `srand`

```c
int  rand(void);
void srand(unsigned int seed);
```

- `rand` takes nothing and **returns** a new number from 0 to `RAND_MAX` on every call (`RAND_MAX` is at least 32767).
- `srand` takes the **seed**, the number the sequence starts from, and returns nothing.

To get one from 0 to n − 1, take the remainder:

```c
#include <stdlib.h>

uint32_t die = rand() % 6 + 1;          // 1 to 6
uint32_t led = rand() % 3;              // 0, 1 or 2
```

`rand` is not really random: it starts from a **seed** and every reset gives the same sequence. Call `srand(seed)` once with something that changes from run to run. On the board, the best source is **when the user presses a button**, read from a free-running timer:

```c
void GPIOF_Handler(void)
{
	GPIOF->ICR = SW1;
	if (!seeded)
	{
		srand(SysTick->VAL);            // The exact moment of the first press
		seeded = 1;
	}
	...
}
```

`SysTick->VAL` counts down millions of times a second, so no two presses land on the same value. The low bits of an ADC reading on a floating pin work too.

## `<math.h>`: real-number maths

The TM4C123 has a hardware **FPU** for `float`, so `float` maths is fast. `double` has no hardware: every `double` operation runs as a software routine, slower and bigger. So stay in `float`:

- Write constants with an **`f`**: `3.3f`, not `3.3`. A plain `3.3` is a `double` and drags the whole expression into software.
- Use the **`f` versions** of the functions: `sqrtf`, `sinf`, `fabsf`, `powf`. Plain `sqrt` takes and returns `double`.

Every function takes `float` and **returns** a `float`; most take one value `x`, a few take two:

```c
float sqrtf(float x);
float powf(float x, float y);
```

| Function | Takes | Returns | Example |
| --- | --- | --- | --- |
| `sqrtf(x)` | `x` ≥ 0 | The square root of `x` | `sqrtf(x * x + y * y)` |
| `fabsf(x)` | Any `x` | `x` without its sign | `fabsf(target - temp) < 0.5f` |
| `roundf(x)` | Any `x` | The nearest whole number, still a `float` | `roundf(2.6f)` is `3.0f` |
| `floorf(x)` / `ceilf(x)` | Any `x` | `x` rounded down / up | `floorf(2.6f)` is `2.0f` |
| `powf(x, y)` | `x`: the base, `y`: the power | x<sup>y</sup> | `powf(level, 2.2f)` |
| `sinf(x)` / `cosf(x)` | `x`: an angle in **radians** | A value from −1 to 1 | `sinf(2 * M_PI * i / 100)` |
| `fmodf(x, y)` | `x`: the value, `y`: what to divide by | The remainder of x / y | `fmodf(angle, 360.0f)` |
| `logf(x)` / `expf(x)` | `logf`: `x` > 0, `expf`: any `x` | ln x / e<sup>x</sup> | NTC thermistor equations |

Outside its range a function returns `NaN` ("not a number"): `sqrtf(-1.0f)` or `logf(0)`. A `NaN` spreads through every calculation it touches, so check the input first.

A sine table for a breathing LED, computed once at start-up and then only read:

```c
#include <math.h>

#define M_PI 3.14159265f
uint16_t wave[100];

for (int i = 0; i < 100; i++)           // 100 steps: one full sine period
	wave[i] = (uint16_t)(500 + 499 * sinf(2 * M_PI * i / 100));   // 1 to 999
```

- `M_PI` isn't part of standard C, so define it yourself if Keil complains.
- Converting `float` to an integer **cuts off** the fraction: `(int)2.9f` is 2. Use `(int)roundf(x)` to round.
- Keep `math.h` out of interrupt handlers when you can. `sinf` and `powf` take hundreds of cycles; a table built in `main` and indexed in the handler costs one read. The [PWM extra](../extras/pwm) does this with its gamma table.

## `<stdio.h>`: `snprintf`

```c
int snprintf(char *buf, size_t size, const char *format, ...);
```

- `buf`: the `char` array to write the text into.
- `size`: how big `buf` is, so it can't write past the end. Always `sizeof buf`.
- `format`: the text, with a `%` code where each value goes: `"T=%d C"`.
- `...`: the values, one per `%` code, in the same order.
- **Returns** how many characters the full text needed. If that's `size` or more, the text was cut off to fit.

The `%` codes and what to watch out for are in [Printing Numbers](./printing-numbers#any-number-snprintf).

## What it costs

MDK-Lite stops at **32 KB of code**. Most functions here add a few hundred bytes. The heavy ones:

| Using | Adds roughly | Instead |
| --- | --- | --- |
| `snprintf` with `%d`, `%s` | A few KB | Fine for every lab |
| `snprintf` with `%f` | Several KB more | [Fixed point](./printing-numbers#decimals-without-float): `%d.%d` |
| `double` anywhere | Software maths routines | `float` and `f` constants |
| `printf`, `scanf` | Nothing works: no console | `snprintf` + `UART0_WriteString` |

If you hit `L6050U: The code size of this image exceeds the maximum allowed`, look for a `%f` or a `double` first. Ticking **Options for Target → Target → Use MicroLIB** also swaps in a smaller library and often gets you back under the limit.

## Common mistakes

::: details Forgetting the `#include`
Without `#include <math.h>`, the compiler doesn't know what `sqrtf` takes or returns. Arm Compiler 6 reports *implicit declaration of function*: add the header, never ignore it.
:::

::: details `rand()` gives the same numbers every time
No `srand`, or `srand` called with a constant. Seed it once from a timer at the moment of a button press.
:::

::: details `rand() % 6` called in the wrong place
Every `rand()` call is a new number. `if (rand() % 2 == 0) ... else if (rand() % 2 == 1)` rolls twice. Roll once into a variable, then test the variable.
:::

::: details Degrees passed to `sinf`
`sinf(90)` is not 1: the angle is in radians. Convert with `deg * M_PI / 180`.
:::

::: details Comparing `float`s with `==`
`0.1f + 0.2f == 0.3f` can be false: floats are rounded. Compare with a margin, `fabsf(a - b) < 0.001f`, or keep the value in whole units.
:::

## Check yourself

<PrelabQuiz id="note-c-library" title="Five questions on the C library">

1. What does `strcmp(a, b)` return when the two strings are equal?
   - [ ] 1
   - [x] 0
   - [ ] −1
   - [ ] The length of the string
   > 0 means equal, so the test is `if (strcmp(a, b) == 0)`.

2. `values` is a `uint32_t` array. After `memset(values, 1, sizeof values)`, what is each element?
   - [ ] 1
   - [x] `0x01010101`
   - [ ] `0xFFFFFFFF`
   - [ ] 0
   > `memset` fills every **byte** with 1, and each element is four bytes.

3. After `strtol(s, &end, 10)`, `end` equals `s`. What does that mean?
   - [ ] The number was 0
   - [ ] The number was too big
   - [x] There was no number at the start of `s`
   - [ ] The string was empty
   > `end` points where reading stopped. If it didn't move, no digit was read.

4. A dice program gives the same rolls after every reset. Why?
   - [ ] `rand()` only works once
   - [x] `srand` wasn't called with a value that changes from run to run
   - [ ] `rand() % 6` is always the same
   - [ ] The FPU is off
   > The sequence starts from the seed. Seed it once from a timer at the moment of a button press.

5. Why does `sinf(90)` not give 1?
   - [ ] `sinf` only takes integers
   - [x] The angle is in radians, not degrees
   - [ ] It needs `sin`, not `sinf`
   - [ ] 90 must be written `90.0`
   > 90° is π/2 radians: `sinf(90 * M_PI / 180)`.

</PrelabQuiz>
