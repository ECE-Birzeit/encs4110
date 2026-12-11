---
title: "UART Receive Buffer"
short: "UART receive buffer"
group: "Peripherals"
order: 4
description: "Receive UART text without blocking the program: the receive interrupt, collecting a line with echo and backspace for a command reader, and a ring buffer for character-by-character input."
outline: deep
---

# UART Receive Buffer

`UART0_ReadChar` and `UART0_ReadString` from [Experiment 10](/experiments/exp10-uart) **wait**: the program stops until a key arrives. That's fine for an echo server, but in a program that also blinks LEDs, reads the ADC and updates the LCD, everything freezes while it waits for you to type.

The fix is the same as for buttons: let an **interrupt** take each character as it arrives, store it, and let the rest of the program look at it when it's ready. This page shows two ways to store it:

| You need | Use |
| --- | --- |
| Whole commands typed in PuTTY and ended with Enter: `red`, `delay 250` | [A line buffer](#a-line-buffer-for-commands) |
| Single keys, handled one by one: `r`, `g`, `+`, `-` | [A ring buffer](#a-ring-buffer-for-single-characters) |

## The receive interrupt

Add these to `UART0_Init`, just before the last line, where `UART0->CTL` turns the UART on:

```c
UART0->IM  |= (1 << 4) | (1 << 6);              // RXIM and RTIM: receive and receive time-out
UART0->ICR  = (1 << 4) | (1 << 6);              // Clear any old flags
NVIC_EnableIRQ(UART0_IRQn);                     // Interrupt 5
```

**Why two interrupts?** With the FIFO on, `RXIM` alone fires only when the receive FIFO is half full: 8 characters. A single key press would sit in the FIFO, unseen. `RTIM`, the **time-out** interrupt, fires when characters have been waiting in the FIFO and nothing more has arrived for a short time. Together they catch every character, whether it arrives alone or in a burst.

The handler empties the FIFO with a loop, so it takes every character that's waiting, not just one:

```c
void UART0_Handler(void)
{
	UART0->ICR = (1 << 4) | (1 << 6);           // Clear both flags

	while ((UART0->FR & (1 << 4)) == 0)         // RXFE = 0: the FIFO has a character
	{
		char c = UART0->DR & 0xFF;
		// Store c: see the two versions below
	}
}
```

The bits are in the datasheet: `RXIM` and `RTIM` in [UARTIM, p. 924](/datasheets/tm4c123gh6pm.pdf#page=924), `RXFE` in [UARTFR, p. 911](/datasheets/tm4c123gh6pm.pdf#page=911).

## A line buffer for commands

The handler collects characters until Enter, then raises a flag. The main loop sees the flag, handles the command, and lowers it.

```c
#include <string.h>
#include <stdlib.h>
#include "uart.h"

#define LINE_LEN  32

volatile char line[LINE_LEN];                   // The finished command, '\0'-terminated
volatile int  line_ready = 0;                   // 1: line holds a command for main

void UART0_Handler(void)
{
	static int n = 0;                           // Characters so far

	UART0->ICR = (1 << 4) | (1 << 6);

	while ((UART0->FR & (1 << 4)) == 0)
	{
		char c = UART0->DR & 0xFF;

		if (line_ready)                         // main hasn't handled the last command:
			continue;                           // drop what's typed meanwhile

		if (c == '\r')                          // Enter: the command is complete
		{
			line[n] = '\0';
			n = 0;
			line_ready = 1;
			UART0->DR = '\r'; UART0->DR = '\n'; // Move PuTTY to a new line
		}
		else if ((c == '\b' || c == 0x7F) && n > 0)   // Backspace (PuTTY sends 0x7F)
		{
			n--;
			UART0->DR = '\b'; UART0->DR = ' '; UART0->DR = '\b';   // Erase it on screen
		}
		else if (c >= ' ' && n < LINE_LEN - 1)  // A printable character, and room for it
		{
			line[n++] = c;
			UART0->DR = c;                      // Echo it, so you see what you type
		}
	}
}
```

- **Echo:** PuTTY doesn't show what you type; the board sends each character back. The handler writes `DR` directly: the transmit FIFO has room for 16 characters, which is plenty for an echo.
- **Backspace:** PuTTY sends `0x7F` by default (some terminals send `'\b'`). Erasing on screen is "back, space, back".
- **Full line:** characters past `LINE_LEN - 1` are ignored, so the array never overflows.

The main loop:

```c
int main(void)
{
	UART0_Init();
	// ... LEDs, timers, ...

	while (1)
	{
		if (line_ready)
		{
			char *cmd = (char *)line;

			if (strcmp(cmd, "red") == 0)
				LED_SHOW(RED);
			else if (strncmp(cmd, "delay ", 6) == 0)
				delay_ms_setting = strtol(cmd + 6, NULL, 10);
			else
				UART0_WriteString("unknown command\r\n");

			line_ready = 0;                     // Ready for the next command
		}

		// ... everything else keeps running ...
	}
}
```

`strcmp`, `strncmp` and `strtol` are explained in [The C Standard Library](./c-library).

## A ring buffer for single characters

When every key is its own command, keep the characters in a **ring buffer**: an array that the handler writes into at one end (`head`) and the main loop reads from at the other (`tail`). Both indexes wrap round to 0 at the end of the array, so it's used over and over.

```c
#define RX_SIZE  16                             // A power of 2

volatile char     rx[RX_SIZE];
volatile uint32_t head = 0;                     // Next free slot: written by the handler
volatile uint32_t tail = 0;                     // Next character to read: by main

void UART0_Handler(void)
{
	UART0->ICR = (1 << 4) | (1 << 6);

	while ((UART0->FR & (1 << 4)) == 0)
	{
		char c = UART0->DR & 0xFF;
		uint32_t next = (head + 1) % RX_SIZE;

		if (next != tail)                       // Not full
		{
			rx[head] = c;
			head = next;
		}                                       // Full: the character is dropped
	}
}

int UART0_GetChar(void)                         // -1 if nothing has arrived
{
	if (tail == head)                           // Empty
		return -1;

	char c = rx[tail];
	tail = (tail + 1) % RX_SIZE;
	return c;
}
```

The main loop asks for a character and carries on when there isn't one:

```c
while (1)
{
	int c = UART0_GetChar();
	if (c == '+') speed++;
	if (c == '-') speed--;

	// ... everything else keeps running ...
}
```

- **Empty** is `head == tail`. **Full** is "one more would make them equal", so the buffer holds `RX_SIZE - 1` characters. That one wasted slot is what keeps full and empty different.
- Only the handler changes `head`, only `main` changes `tail`. Each side reads the other's index but never writes it, so the two can't step on each other, and no interrupt needs turning off.
- `UART0_GetChar` returns `int`, not `char`, so that −1 can't be mistaken for a real character.

## Common mistakes

::: details Single key presses arrive late, or eight at a time
Only `RXIM` is enabled: with the FIFO on, it waits for 8 characters. Enable `RTIM` too, as above.
:::

::: details The handler runs again and again
The flags weren't cleared, or the FIFO wasn't emptied. Write both bits to `ICR` and read `DR` until `RXFE` is 1.
:::

::: details Commands never match
PuTTY ends a line with `'\r'` only. If you compare `"red\r"` with `"red"`, `strcmp` says they differ: end the line at the `'\r'`, as the handler does, and don't store it.
:::

::: details Calling `UART0_ReadChar` as well
Once the interrupt takes the characters, a blocking `UART0_ReadChar` in `main` waits forever: the handler empties the FIFO first. Use one or the other.
:::

::: details Long messages written from the handler
`UART0_WriteString` waits while the transmit FIFO is full. A long message from inside the handler holds up every other interrupt of the same or lower priority. Echo single characters in the handler; print longer replies from `main`.
:::
