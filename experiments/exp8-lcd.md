---
title: "Character LCD Display Interface"
short: "Parallel LCD"
description: "This experiment introduces LCD interfacing using the HD44780-based 16x2 character display module."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.8"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=649"
part: "Part 2: TM4C123 LaunchPad"
---

# Character LCD Display Interface

This experiment introduces LCD interfacing using the HD44780-based 16x2 character display module. You will learn the controller’s architecture, implement 4-bit communication mode to minimize GPIO usage, and create a reusable LCD driver library with functions for initialization, command transmission, and data display. By the end of this lab, you will be able to interface an LCD with the TM4C123 microcontroller and create interactive display applications combining LCD output with GPIO input and interrupts.

## Objectives

- Understand the architecture and operation of the HD44780-based 16x2 LCD module.
- Differentiate between command and data registers and their respective control signals.
- Configure the LCD in 4-bit mode to minimize GPIO pin usage.
- Implement the initialization sequence for 4-bit LCD operation.
- Send commands and data to the LCD using proper timing and enable pulse sequences.
- Display text strings at specific cursor positions on the LCD.
- Implement scrolling and dynamic display effects using LCD commands.
- Integrate LCD interfacing with GPIO and interrupt-driven input from push buttons.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in [Chapter 8 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.8).

- **Wiring (4-bit mode):** RS to PB0, RW to PB1 (held low: write only), E to PB2, D4 to D7 to PB4 to PB7. The LCD runs on 5 V (VBUS), with a potentiometer on V0 for contrast.
- **RS** picks what a byte is: 0 = a command, 1 = a character to show.
- **Sending a byte in 4-bit mode:** put the upper 4 bits on D4 to D7 and pulse E (high, then low: the LCD reads on the falling edge), then the same for the lower 4 bits.
- **Start-up:** wait 50 ms, send `0x3` three times and `0x2` once (upper nibble only), then the commands below. The driver's `LCD_Init()` does all of this.
- **Commands you'll use:** `0x01` clear, `0x02` cursor home, `0x06` cursor moves right, `0x0C` display on, cursor off, `0x28` 4-bit, 2 lines, `0x18` / `0x1C` shift the display left / right.
- **Cursor position:** line 1 is `0x80 + column`, line 2 is `0xC0 + column` (columns 0 to 15).
- **Delays:** about 2 ms after clear or home, 1 to 2 ms after other commands. The driver uses SysTick for `delay_us()` and `delay_ms()`.
:::

## Example: Basic LCD Driver Implementation

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, and make sure its blinking-LED test works.
:::

![Wiring the 16x2 LCD: a 5 V rail from VBUS and a GND rail; VSS and K to GND, VDD and A to 5 V; a 10 kilo-ohm contrast potentiometer with its outer pins on 5 V and GND and its middle pin to V0; RS, RW and E to PB0, PB1 and PB2; D4 to D7 to PB4 to PB7; D0 to D3 not connected](/images/exp8/lcd-wiring.svg)

The figure above shows the complete wiring diagram for connecting the 16×2 LCD module to the TM4C123 microcontroller using 4-bit mode. The connections are:
- **Power**: VDD to VBUS, VSS to Ground, V0 to the middle pin of the contrast potentiometer, whose outer pins go to VBUS and Ground
- **Control**: RS to PB0, RW to PB1 (held low by the code: write only), E to PB2
- **Data**: D4-D7 to PB4-PB7 respectively
- **Backlight**: A to VBus, K to Ground

The contrast potentiometer (typically 10 kΩ) allows adjustment of the display visibility - rotating it changes the voltage on V0 pin between 0V and VDD.

The following code is a complete LCD driver in 4-bit mode. Use one set of files: `main.c`, `lcd.h` and `lcd.c`, or the three `_defines` versions, which use named bits and include each other.

::: code-group
<<< @/snippets/lcd/main.c{c} [main.c]
<<< @/snippets/lcd/main_defines.c{c} [main_defines.c]
:::

::: code-group
<<< @/snippets/lcd/lcd.h{c} [lcd.h]
<<< @/snippets/lcd/lcd_defines.h{c} [lcd_defines.h]
:::

::: code-group
<<< @/snippets/lcd/lcd.c{c} [lcd.c]
<<< @/snippets/lcd/lcd_defines.c{c} [lcd_defines.c]
:::

### Code Explanation

**Initialization Sequence**

The `LCD_Init()` function implements the complete 4-bit initialization:
1. Enables the PORTB clock, then polls `SYSCTL->PRGPIO` bit 1 until it reads back as ready before touching `GPIOB` (the peripheral-ready alternative to the fixed-`NOP` delay used in [Experiment 5](./exp5-gpio-output)), and configures the pins as outputs. The driver also configures PB1 (`RW`) as an output and drives it low in software, the code-level equivalent of wiring RW to ground, so no physical wire from PB1 to the LCD's RW pin is required.
2. Waits 50 ms for LCD power-on stabilization
3. Sends `0x03` (upper nibble) three times with delays (8-bit mode reset)
4. Sends `0x02` (upper nibble) to switch to 4-bit mode
5. Sends configuration commands: `0x28` (4-bit, 2 lines), `0x0C` (display on), `0x06` (entry mode), `0x01` (clear). The `_defines` version names them in `lcd.h`.

**Nibble Transmission**

The `LCD_SendNibble()` function:
- Masks out current data bits (PB4-PB7)
- Places the 4-bit nibble on PB4-PB7 (shifted left by 4)
- Generates enable pulse: delay → E high → delay → E low → delay

**Command vs. Data**
- `LCD_Command()`: Sets RS=0, sends upper nibble, sends lower nibble
- `LCD_Data()`: Sets RS=1, sends upper nibble, sends lower nibble

**Cursor Positioning**

The `LCD_SetCursor(row, col)` function calculates the DDRAM address:
```c
address = (row == 0 ? 0x80 : 0xC0) + col;    // Line 1 starts at 0x80, line 2 at 0xC0
```
Then sends the address as a command.

**String Printing**

The `LCD_Print(str)` function iterates through the string and sends each character using `LCD_Data()`.

<Checklist id="examples" title="Example checklist">

- Is the LCD wired as in the figure, and does the example's text appear?
- Did you turn the potentiometer until the characters are clear?
- Can you say what RS selects, and what the falling edge of E does?
- Can you say why initialization sends `0x03` three times, then `0x02`?

</Checklist>

## Lab work
### Lab work 1: Display Your Name and ID

Update the main program to display your name on the first line and your student ID on the second line of the LCD.

**Requirements:**
- Clear the display
- Set cursor to line 1, column 0
- Print your name (up to 16 characters)
- Set cursor to line 2, column 0
- Print your student ID

**Hint:**
```c
LCD_Clear();
LCD_SetCursor(0, 0);  // Line 1
LCD_Print("Your Name");
LCD_SetCursor(1, 0);  // Line 2
LCD_Print("ID: 1234567");
```

### Lab work 2: Button-Controlled Name Scrolling

Write a program that displays your name on the LCD and allows the user to scroll the text left or right using the two on-board push buttons (SW1 and SW2).

**Requirements:**
- Display your name on line 1
- Configure SW1 (PF4) and SW2 (PF0) with GPIO interrupts (falling edge, internal pull-up)
- When SW1 is pressed: Shift display left (command `0x18`)
- When SW2 is pressed: Shift display right (command `0x1C`)
- The display should not scroll automatically; only respond to button presses

### Lab work 3: Bidirectional Continuous Scrolling

Write a program that displays your name on line 1 and your student ID on line 2, with continuous scrolling in opposite directions after a button press.

**Requirements:**
- Display your name on line 1 and ID on line 2
- Initially, the display is static (no scrolling)
- When SW1 is pressed, start continuous scrolling:
  - Line 1 scrolls right
  - Line 2 scrolls left
- Pressing SW1 again stops the scrolling
- Use a timer interrupt to handle the scrolling at a fixed interval (e.g., every 500 ms)

**Hint:**
The display-shift commands from Task 2 (`0x18`/`0x1C`) move **both** lines together, so they cannot scroll the two lines in opposite directions. Instead, keep each line's text in a 16-character buffer padded with spaces. On every timer tick, rotate line 1's buffer one position right and line 2's buffer one position left, then rewrite both lines with `LCD_SetCursor()` and `LCD_Print()`.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: is your name on line 1 and your student ID on line 2?
- Lab work 2: does SW1 shift the display left and SW2 right, only when pressed?
- Lab work 3: after SW1, do the two lines scroll in opposite directions, timed by a timer, and stop on the next press?
- Can you say why the `0x18` and `0x1C` shift commands can't scroll the two lines in opposite directions?

</Checklist>
