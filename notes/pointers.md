---
title: "Pointers"
short: "Pointers"
group: "C Reference"
order: 2
description: "What a pointer is, & and *, letting a function change your variables, arrays and strings, structs and ->, and passing a struct or a port's registers to one function instead of copying the code for each button, LED or port."
outline: deep
---

# Pointers

A pointer is a variable that holds an address. You already use them in every program: `GPIOF->DATA` is a pointer at work. This note starts from the two operators, then shows the thing pointers are most useful for in the lab: **writing one function that works on any button, LED or port**, instead of copying the same lines for each one.

The short version is in [C Review](./c-review#pointers); this page goes further.

## Addresses, & and *

Every variable lives somewhere in memory, and that place has a number: its address. RAM on the TM4C123 starts at `0x2000.0000`.

![Memory as numbered boxes. At address 0x2000.0004 is x, holding 10. At address 0x2000.0008 is p, holding 0x2000.0004, the address of x; an arrow goes from p to x. uint32_t x = 10; uint32_t *p = &x; then *p is the box p points at, so *p = 25 changes x to 25.](/images/notes/pointer-memory.svg)

```c
uint32_t x = 10;
uint32_t *p = &x;                       // & : "the address of x". p now holds 0x2000.0004
*p = 25;                                // * : "the box at the address in p". x is now 25
uint32_t y = *p;                        // Reads x: y is 25
```

| Write | Read it as | Gives |
| --- | --- | --- |
| `uint32_t *p` | p is a pointer to a `uint32_t` | A declaration |
| `&x` | the address of x | An address |
| `*p` | the value at the address in p | The variable p points to |
| `p->field` | the field of the struct p points to | Same as `(*p).field` |

The `*` means two different things: in a **declaration** (`uint32_t *p`) it says "p is a pointer"; in an **expression** (`*p = 25`) it follows the pointer.

### The type tells how much to read

`uint32_t *` reads 4 bytes at the address, `uint8_t *` reads 1, `uint16_t *` reads 2. Keep the pointer's type the same as the thing it points to, or the read gets the wrong number of bytes.

### A pointer must point somewhere

```c
uint32_t *p;                            // Holds whatever was in that RAM: a random address
*p = 5;                                 // Writes to that random address: often a HardFault

uint32_t *q = NULL;                     // NULL (from <stddef.h>): "points nowhere"
if (q != NULL)                          // Check before you use it
	*q = 5;
```

Give every pointer a value when you declare it: an address, or `NULL`.

## Letting a function change your variables

Function parameters are **copies**, so a function can't change the caller's variables, and `return` gives back only one value. Pass addresses instead:

```c
// Splits a time in ms into minutes and seconds: two results
void split_time(uint32_t ms, uint32_t *min, uint32_t *sec)
{
	*min = ms / 60000;
	*sec = (ms / 1000) % 60;
}

uint32_t m, s;
split_time(ms_now, &m, &s);             // Pass where to put the answers
```

Inside the function, `*min = ...` writes into the caller's `m`. Forgetting the `&` in the call is the classic mistake: the compiler warns ("makes pointer from integer"), so read the warnings.

## Arrays and strings

An array's name is the address of its first element. Passing an array to a function passes that address, so the function works on the caller's array, not a copy. The function can't tell how long the array is, so pass the length too:

```c
uint32_t average(const uint16_t *samples, uint32_t n)
{
	uint32_t sum = 0;
	for (uint32_t i = 0; i < n; i++)
		sum += samples[i];              // samples[i] is *(samples + i)
	return sum / n;
}

uint16_t readings[8];
uint32_t avg = average(readings, 8);    // readings is &readings[0]
```

`p + 1` moves to the **next element**, not the next byte: for a `uint16_t *` that is 2 bytes on, for a `uint32_t *` 4 bytes. (In assembly you do that step yourself: see the `LSL #2` in the [Assembly note](./assembly).)

A string is a `char` array that ends with `0`, so a function can walk it with a pointer until it reaches the end:

```c
void uart_puts(const char *s)
{
	while (*s != '\0')
	{
		uart_putc(*s);
		s++;                            // Next character
	}
}

uart_puts("Hello\r\n");
```

`const` says the function only reads through the pointer. It also lets you pass a string constant, which lives in flash and can't be written.

## Structs and ->

With a pointer to a struct, reach the fields with `->`:

```c
typedef struct
{
	uint8_t  pin;
	uint8_t  last;
	uint32_t presses;
} Button;

Button sw1 = { (1 << 4), 1, 0 };
Button *b = &sw1;

b->presses++;                           // Same as (*b).presses++, same as sw1.presses++
```

Pass structs to functions **by pointer** (`Button *b`), not by value (`Button b`): by value the function gets a copy, so its changes are lost, and the whole struct is copied on every call.

## Cut the code down: pass a struct

Without pointers, each button gets its own variables and its own copy of the code. Three buttons that each toggle an LED when pressed:

```c
uint8_t sw1_last = 1, sw2_last = 1, ext_last = 1;

void check_buttons(void)
{
	uint8_t sw1 = (GPIOF->DATA & (1 << 4)) != 0;
	if (sw1_last == 1 && sw1 == 0)      // Was released, now pressed
		GPIOF->DATA ^= (1 << 1);        // Toggle red
	sw1_last = sw1;

	uint8_t sw2 = (GPIOF->DATA & (1 << 0)) != 0;
	if (sw2_last == 1 && sw2 == 0)
		GPIOF->DATA ^= (1 << 3);        // Toggle green
	sw2_last = sw2;

	uint8_t ext = (GPIOD->DATA & (1 << 6)) != 0;
	if (ext_last == 1 && ext == 0)
		GPIOD->DATA ^= (1 << 0);        // Toggle the LED on PD0
	ext_last = ext;
}
```

The three blocks differ only in the port, the pin, the LED and the saved level. Put those in a struct, write the block **once** with a `Button *` parameter, and loop over an array:

```c
typedef struct
{
	GPIOA_Type *port;                   // The port the button is on
	uint8_t     pin;                    // Its bit mask
	uint8_t     last;                   // Level at the last check (1 = released)
	GPIOA_Type *led_port;               // The LED it toggles
	uint8_t     led_pin;
} Button;

Button buttons[] = {
	{ GPIOF, (1 << 4), 1, GPIOF, (1 << 1) },   // SW1 toggles red
	{ GPIOF, (1 << 0), 1, GPIOF, (1 << 3) },   // SW2 toggles green
	{ GPIOD, (1 << 6), 1, GPIOD, (1 << 0) },   // PD6 toggles the LED on PD0
};
#define N_BUTTONS (sizeof buttons / sizeof buttons[0])

void button_check(Button *b)
{
	uint8_t now = (b->port->DATA & b->pin) != 0;
	if (b->last == 1 && now == 0)
		b->led_port->DATA ^= b->led_pin;
	b->last = now;
}

void check_buttons(void)
{
	for (uint32_t i = 0; i < N_BUTTONS; i++)
		button_check(&buttons[i]);      // & : pass the address of this button
}
```

- A fourth button is **one more line in the table**, not four more lines of code. A bug fixed in `button_check` is fixed for every button.
- `b->port->DATA` reads right to left as "the DATA register of the port this button is on": `b->port` is a `GPIOA_Type *`, and `->DATA` follows it (next section).
- Compiled with GCC at `-O1`, `check_buttons` went from 144 bytes of code to 80 (32 for the loop, 48 for `button_check`), and each extra button costs a 16-byte table entry instead of about 48 bytes of code. Keil's numbers differ a little; the gap grows with every button.
- The same shape works for anything you have several of: LEDs, sensors on different ADC channels, timers with different periods. For debounced buttons, keep the time of the last change in the struct too; see [Debouncing with SysTick](./debouncing).

## Cut the code down: pass the registers

`GPIOF` isn't a special word. The header defines it as a pointer:

```c
#define GPIOF_BASE   0x40025000UL
#define GPIOF        ((GPIOA_Type *) GPIOF_BASE)     // A pointer to a struct of registers
```

`GPIOA_Type` is a struct whose fields are the port's registers, in the order and at the offsets the datasheet gives. **Every GPIO port has the same layout**, so `GPIOA`–`GPIOF` are the same type, each pointing at its own base address:

![GPIOD and GPIOF are pointers. GPIOD holds 0x4000.7000 and GPIOF holds 0x4002.5000, the base of each port. Both ports have the same register layout: DATA at +0x3FC, DIR at +0x400, PUR at +0x510 and DEN at +0x51C. So port->DIR is the register 0x400 past whichever base the pointer holds: 0x4000.7400 for GPIOD and 0x4002.5400 for GPIOF. One function that takes a port pointer can set up any port.](/images/notes/port-pointers.svg)

That means a function can take the port as a parameter. Setting up pins one register at a time, port by port:

```c
GPIOF->DIR |= (1 << 1) | (1 << 2) | (1 << 3);        // PF1–PF3: RGB LED
GPIOF->DEN |= (1 << 1) | (1 << 2) | (1 << 3);
GPIOF->DIR &= ~((1 << 4) | (1 << 0));                // PF4, PF0: SW1, SW2
GPIOF->PUR |= (1 << 4) | (1 << 0);
GPIOF->DEN |= (1 << 4) | (1 << 0);
GPIOD->DIR |= 0x0F;                                  // PD0–PD3: four LEDs
GPIOD->DEN |= 0x0F;
GPIOD->DIR &= ~(1 << 6);                             // PD6: external button
GPIOD->PUR |= (1 << 6);
GPIOD->DEN |= (1 << 6);
```

The same with two small functions that take a `GPIOA_Type *`:

```c
void port_output(GPIOA_Type *port, uint8_t pins)
{
	port->DIR |= pins;
	port->DEN |= pins;
}

void port_input_pullup(GPIOA_Type *port, uint8_t pins)
{
	port->DIR &= ~pins;
	port->PUR |= pins;
	port->DEN |= pins;
}

port_output(GPIOF, (1 << 1) | (1 << 2) | (1 << 3));  // RGB LED
port_input_pullup(GPIOF, (1 << 4) | (1 << 0));       // SW1, SW2
port_output(GPIOD, 0x0F);                            // PD0–PD3
port_input_pullup(GPIOD, (1 << 6));                  // PD6
```

Each line now says what the pins are for, and a pin can't end up as an output in `DIR` but missing from `DEN`. The clock (`SYSCTL->RCGCGPIO`) and the PF0 unlock still come first, as in Experiment 5.

Other peripherals work the same way. Each kind has one struct type, and every copy of it is a pointer of that type:

| Peripheral | Type | Pointers |
| --- | --- | --- |
| GPIO port | `GPIOA_Type *` | `GPIOA`–`GPIOF` |
| UART | `UART0_Type *` | `UART0`–`UART7` |
| General-purpose timer | `TIMER0_Type *` | `TIMER0`–`TIMER5` |
| ADC | `ADC0_Type *` | `ADC0`, `ADC1` |

```c
void uart_putc(UART0_Type *uart, char c)
{
	while (uart->FR & (1 << 5)) {}      // TXFF: wait while the transmit FIFO is full
	uart->DR = c;
}

uart_putc(UART0, 'A');                  // To the PC
uart_putc(UART1, 'A');                  // To another board: same code
```

## What the header does underneath

`GPIOF->DATA` and a raw address are the same thing. The struct just gives the address a name:

```c
// DATA is at offset 0x3FC, so GPIOF->DATA is the 32-bit register at 0x4002.53FC
#define PF_DATA  (*((volatile uint32_t *)0x400253FC))

PF_DATA ^= (1 << 1);                    // Same as GPIOF->DATA ^= (1 << 1)
```

Read it from the inside out: `0x400253FC` is a number; `(volatile uint32_t *)` turns it into a pointer to a 32-bit register; the `*` in front follows it. This is the C form of Experiment 5's assembly: `LDR R1, =0x400253FC`, then `LDR`/`STR` through `R1`.

`volatile` tells the compiler the value can change on its own (a button, a flag set by hardware) and that every read and write matters. Without it, the compiler may read a register once and reuse the value, or drop a write it thinks does nothing. The header marks every register `volatile` for you (`__IO`); a variable shared with an interrupt handler needs it too: see [C Review](./c-review#const-static-volatile).

## Pointers to functions

A function has an address too, so a pointer can hold one and call it. That lets a struct say **what to do**, not only which pin:

```c
typedef struct
{
	GPIOA_Type *port;
	uint8_t     pin;
	uint8_t     last;
	void      (*on_press)(void);        // The function to call when pressed
} Button;

void next_colour(void) { /* ... */ }
void reset_count(void) { /* ... */ }

Button buttons[] = {
	{ GPIOF, (1 << 4), 1, next_colour },
	{ GPIOF, (1 << 0), 1, reset_count },
};

// In button_check:
if (b->last == 1 && now == 0)
	b->on_press();                      // Calls next_colour or reset_count
```

The interrupt vector table in the startup file is exactly this: an array of function pointers, one per interrupt, which is why the handler names must match.

## Common mistakes

| Mistake | What happens | Fix |
| --- | --- | --- |
| Using a pointer before giving it a value | Writes to a random address: wrong variables change, or a HardFault | Declare it with an address or `NULL` |
| `split_time(ms, m, s)` without `&` | The values are used as addresses | Pass `&m, &s`; read the compiler warning |
| Returning the address of a local variable | The variable is gone after the return; the pointer points at reused stack | Return the value, or have the caller pass a pointer to fill |
| Passing a struct by value | The function changes a copy | Pass `&sw1`, take `Button *b` |
| `uint8_t *` to a 32-bit register | Reads or writes one byte instead of four | Keep the pointer type the same as the data |
| A shared variable without `volatile` | The main loop never sees the change the handler made | Declare it `volatile` |
| Walking past the end of an array | Overwrites the next variable in RAM | Pass the length and stop at it |

A HardFault that stops on a line using a pointer is almost always one of the first two rows. [Debugging in Keil](./debugging) shows how to find the line.

## Check yourself

<PrelabQuiz id="note-pointers" title="Five questions on pointers">

1. `uint32_t x = 7; uint32_t *p = &x; *p = 9;` What is `x` now?
   - [ ] 7
   - [x] 9
   - [ ] The address of p
   - [ ] It doesn't compile
   > `*p` is the variable p points to, which is x.

2. A function must give back both the minimum and the maximum of an array. Which signature works?
   - [ ] `uint16_t min_max(uint16_t *a, uint32_t n)`
   - [x] `void min_max(const uint16_t *a, uint32_t n, uint16_t *min, uint16_t *max)`
   - [ ] `void min_max(uint16_t a[], uint32_t n, uint16_t min, uint16_t max)`
   - [ ] `void min_max(uint16_t a, uint32_t n)`
   > `return` gives one value, and plain parameters are copies. The two results need two pointers the function can write through.

3. `uint32_t *p` holds `0x2000.0010`. What address does `p + 1` hold?
   - [ ] `0x2000.0011`
   - [ ] `0x2000.0012`
   - [x] `0x2000.0014`
   - [ ] `0x2000.0018`
   > `+ 1` moves one element on, and a `uint32_t` is 4 bytes.

4. Why can one `port_output(GPIOA_Type *port, uint8_t pins)` set up both Port D and Port F?
   - [ ] The function copies the port's registers into RAM first
   - [x] Every GPIO port has the same register layout, so `port->DIR` is the same offset from whichever base address `port` holds
   - [ ] `GPIOD` and `GPIOF` are the same address
   - [ ] The compiler writes a separate copy for each port
   > `GPIOD` and `GPIOF` are pointers of the same type to different base addresses; `->DIR` adds the same offset, 0x400, to either.

5. `button_check(Button b)` sets `b.last = now;`, but the next call still sees the old `last`. Why?
   - [ ] `last` should be `volatile`
   - [x] The struct was passed by value, so the function changed a copy
   - [ ] `->` should have been used instead of `.`
   - [ ] The array is too small
   > Take `Button *b`, write `b->last = now;`, and call it with `&buttons[i]`.

</PrelabQuiz>
