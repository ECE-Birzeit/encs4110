---
title: "UART Command Line"
short: "UART command line"
order: 5
description: "A training assignment: control the board by typing commands in PuTTY, such as red on or blink blue 250, and get answers back. UART, strings and parsing."
outline: deep
---

# UART Command Line

Type commands on your PC and the board obeys: turn LEDs on and off, make them blink at a given speed, ask what the buttons are doing. A tiny command line, like the ones in routers and 3D printers.

::: tip What it trains
**Level:** 2 of 4 (after Experiment 10)

- UART in both directions ([Experiment 10](/experiments/exp10-uart))
- Strings: comparing words and reading numbers out of text
- Doing things over time while still listening ([Non-blocking timing](/notes/non-blocking-timing))
:::

## What it does

Open PuTTY on the board's COM port at 115200 baud. The board prints a `>` prompt, and each line you type is a command:

```text
> help
Commands: red|green|blue on|off, blink <colour> <ms>, stop, status
> red on
OK
> blink blue 250
OK
> status
red on, green off, blue blinking 250 ms, presses SW1 3 SW2 0
> purple on
Unknown colour
```

1. **`red on`**, **`green off`**, ...: switch one LED.
2. **`blink <colour> <ms>`**: blink that LED with that half-period, while still listening to commands.
3. **`stop`**: stop blinking.
4. **`status`**: report each LED and how many times each button was pressed.
5. Anything else gets a short error message, never a crash.

## Starter code

Start from this program. It compiles and runs, but does nothing yet. The provided part sets up the board: the LEDs and `set_leds()`, the two buttons, already debounced, calling **`on_press(button)`** once per press (0 is SW1, 1 is SW2), and **`ms`**, a millisecond clock. It also has UART0 ready (`uart_puts()`, `uart_putc()`, `uart_putnum()`, `uart_ready()`, `uart_getc()`), `starts_with()` for comparing words, and a main loop that collects each line you type and calls `handle_command()` with it. Everything under **Yours** is up to you: the comments say what each part is for, not how to write it. Add variables, states and functions as you need them.

<<< @/snippets/training/command-line.c#yours{c}

::: details The whole starter program
<<< @/snippets/training/command-line.c#full{c}
:::

## Stretch goals

- **Button events:** the board prints `SW1 pressed` by itself when a button is pressed, without breaking what you're typing.
- **Brightness:** `bright red 30` sets a PWM level ([PWM](/extras/pwm)).
- **History:** `!!` repeats the last command.
- **Backspace** works while typing.

::: details Hints
- The starter already collects a line and calls `handle_command()` with it.
- `starts_with(line, "red ")` tells you the first word. A number is read digit by digit: `n = n * 10 + (c - '0')`.
- Blinking happens in the main loop, timed with `ms`: the command only sets what to blink and how fast.
- Printing waits for the UART, so print from `main`, not from `on_press()`: let the handler set a flag.
:::

<Checklist id="training-command-line" title="Checklist">

- Do `red on` and `red off` switch the red LED, with `OK` back?
- Does `blink blue 250` blink blue while you keep typing other commands?
- Does `status` report the LEDs and the button counts?
- Does a wrong command get an error message?

</Checklist>
