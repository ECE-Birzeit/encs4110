---
title: "UART Command Line"
short: "UART command line"
order: 9
description: "A training assignment: control the board by typing commands in PuTTY, such as red on or blink blue 250, and get answers back. UART, strings and parsing."
outline: deep
---

# UART Command Line

Type commands on your PC and the board obeys: LEDs on and off, blinking at a given speed, a status report. A tiny command line, like the ones in routers and 3D printers.

::: tip What it trains
**Level:** 3 of 4 (after Experiment 10)

- UART in both directions ([Experiment 10](/experiments/exp10-uart))
- Comparing words and reading numbers out of text
- A timer doing work while the program waits for input
:::

![Commands typed in PuTTY go to the board over UART, and the board answers each one: red on, OK; blink blue 250, OK, and blue starts blinking; status, the state of every LED and the button counts; purple on, Unknown colour.](/images/training/command-line.svg)

## Task

Open PuTTY on the board's COM port at 115200 baud. Each line typed is a command; the board answers every one.

- **`red on`**, **`green off`**, ...: switch one onboard LED.
- **`blink <colour> <ms>`**: blink that LED, on and off every `<ms>` milliseconds. The board keeps answering other commands while it blinks.
- **`stop`**: stop blinking.
- **`status`**: one line with each LED's state and how many times each button has been pressed.
- Anything else gets a short error message, never a crash.

## Starter code

UART0 and a few helpers are provided: `uart_puts()`, `uart_putc()`, `uart_getc()`, and `starts_with()` for comparing words. The main loop already collects each line you type and calls `handle_command()` with it.

<<< @/snippets/training/command-line.c#yours{c}

::: details The whole starter program, with the provided part
<<< @/snippets/training/command-line.c#full{c}
:::

## Stretch goals

- **Button events:** the board prints `SW1 pressed` by itself, from the main loop (a handler sets a flag).
- **External LEDs:** `leds 1010` shows a pattern on four LEDs on PD0–PD3.
- **Backspace** works while typing.

::: details Hints
- `starts_with(line, "blink ")` checks the first word; the rest of the line starts 6 characters later. A number is read digit by digit: `n = n * 10 + (c - '0')`.
- Blinking belongs to the timer: the command only sets which LED and the period (`TAILR`); `TIMER0A_Handler` toggles it.
- Printing waits for the UART, so print from `handle_command()` (the main loop), never from a handler.
:::

<Checklist id="training-command-line" title="Checklist">

- Do `red on` and `red off` switch the red LED, with `OK` back?
- Does `blink blue 250` blink blue while other commands still work?
- Does `status` report the LEDs and the button counts?
- Does a wrong command get an error message?

</Checklist>
