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

**Lab Notes for this experiment:** [Printing numbers](/notes/printing-numbers), [Splitting code into files](/notes/multiple-files).

### Pre-lab quiz

Answer these before the lab. Everything you need is in the box above.

<PrelabQuiz id="exp8" title="Before the lab">

1. What does RS = 1 tell the LCD?
   - [x] The byte is a character to show
   - [ ] The byte is a command
   - [ ] The microcontroller wants to read from the LCD
   - [ ] Switch to 8-bit mode
   > RS = 0 sends a command (clear, cursor position, ...), RS = 1 sends a character.

2. Why is RW held low?
   - [ ] It turns on the backlight
   - [ ] It selects 4-bit mode
   - [x] The program only writes to the LCD, never reads it
   - [ ] It clears the display
   > RW = 0 means write. The driver uses fixed delays instead of reading the LCD's busy flag.

3. How is one byte sent in 4-bit mode?
   - [ ] All 8 bits at once on PB0 to PB7
   - [x] Upper 4 bits on D4 to D7 with an E pulse, then the lower 4 bits with another E pulse
   - [ ] Lower 4 bits first, then upper 4 bits
   - [ ] One bit at a time on D4
   > Only D4 to D7 are wired, so each byte goes in two halves, upper half first.

4. When does the LCD read the bits on D4 to D7?
   - [ ] When RS goes high
   - [ ] As soon as they change
   - [x] When E goes from high to low
   - [ ] When RW goes high
   > The LCD latches the data on the falling edge of E, so the data must be on the pins before E drops.

5. Which command clears the display?
   - [x] `0x01`
   - [ ] `0x0C`
   - [ ] `0x28`
   - [ ] `0x06`
   > `0x01` clears it and needs about 2 ms. `0x0C` is display on with the cursor off, `0x28` is 4-bit 2-line mode, `0x06` moves the cursor right.

6. Which command puts the cursor on line 2, column 5?
   - [ ] `0x85`
   - [x] `0xC5`
   - [ ] `0x25`
   - [ ] `0x05`
   > Line 1 starts at `0x80` and line 2 at `0xC0`, so line 2, column 5 is `0xC0 + 5 = 0xC5`.

7. What does the potentiometer on V0 adjust?
   - [ ] The supply voltage
   - [x] The contrast
   - [ ] The speed of the display
   - [ ] Which line is shown
   > With the contrast wrong the screen looks blank or shows only dark boxes, even when the code works.

</PrelabQuiz>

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

The following code is a complete LCD driver in 4-bit mode.

::: code-group
<<< @/snippets/lcd/main.c{c} [main.c]
<<< @/snippets/lcd/lcd.h{c} [lcd.h]
<<< @/snippets/lcd/lcd.c{c} [lcd.c]
:::

::: details Code explanation
**Step 1: What the program does (`main.c`)**

```c
LCD_Init();
LCD_Clear();
LCD_SetCursor(0, 0);
LCD_Print("ENCS4110 Lab");
```

`LCD_Init()` sets up Port B and the LCD. Then the program clears the screen, moves the cursor to line 1, column 0, and prints a string. Every function is in `lcd.c`.

**Step 2: Delays with SysTick**

```c
void delay_us(int us)
{
    SysTick->CTRL = 0;
    SysTick->LOAD = (SystemCoreClock / 1000000) * us - 1;
    SysTick->VAL  = 0;
    SysTick->CTRL = (1 << 2) | (1 << 0);
    while ((SysTick->CTRL & (1 << 16)) == 0);
    SysTick->CTRL = 0;
}

void delay_ms(int ms)
{
    while (ms--)
        delay_us(1000);
}
```

`delay_us()` uses SysTick as a stopwatch: `LOAD` gets 50 clocks per microsecond, bits 2 and 0 of `CTRL` start it with no interrupt, and the `while` waits until bit 16 (`COUNT`) says it reached 0. `delay_ms()` calls it 1000 times per millisecond.

**Step 3: Set up Port B**

```c
void LCD_Init(void)
{
    SYSCTL->RCGCGPIO |= (1 << 1);
    while ((SYSCTL->PRGPIO & (1 << 1)) == 0);

    GPIOB->DIR  |= 0xF7;
    GPIOB->DEN  |= 0xF7;
    GPIOB->DATA &= ~0xF7;

    delay_ms(50);
```

`0xF7` is `1111 0111`: PB0 to PB2 (RS, RW, EN) and PB4 to PB7 (D4 to D7). PB3 isn't used. All seven become outputs and start low, which keeps RW at 0 (write). The LCD needs about 50 ms after power-up before it listens.

**Step 4: Switch the LCD to 4-bit mode**

```c
LCD_SendNibble(0x03);
delay_ms(5);
LCD_SendNibble(0x03);
delay_us(150);
LCD_SendNibble(0x03);
delay_us(150);
LCD_SendNibble(0x02);
delay_us(150);
```

The LCD starts in 8-bit mode and only sees D4 to D7, so these are single nibbles. Three `0x3` nibbles reset it from any state, and `0x2` switches it to 4-bit mode.

**Step 5: The display settings**

```c
LCD_Command(0x28);
LCD_Command(0x0C);
LCD_Command(0x06);
LCD_Command(0x01);
delay_ms(2);
```

From now on every command is a full byte, sent as two nibbles: `0x28` is 4 bits and 2 lines, `0x0C` display on with no cursor, `0x06` moves the cursor right after each character, and `0x01` clears the screen.

**Step 6: Putting a nibble on the pins**

```c
void LCD_EnablePulse(void)
{
    delay_us(1);
    GPIOB->DATA |= (1 << 2);
    delay_us(1);
    GPIOB->DATA &= ~(1 << 2);
    delay_us(1);
}

void LCD_SendNibble(unsigned char nibble)
{
    GPIOB->DATA = (GPIOB->DATA & ~0xF0) | ((nibble << 4) & 0xF0);
    LCD_EnablePulse();
}
```

`LCD_SendNibble()` clears PB4 to PB7 with `& ~0xF0`, then puts the nibble there with `<< 4`, leaving RS and the other pins as they were. `LCD_EnablePulse()` raises EN and lowers it again: the LCD reads D4 to D7 on that falling edge.

**Step 7: Commands and characters**

```c
void LCD_Command(unsigned char command)
{
    GPIOB->DATA &= ~(1 << 0);
    delay_us(1);
    LCD_SendNibble(command >> 4);
    LCD_SendNibble(command & 0x0F);
    delay_ms(2);
}

void LCD_Data(unsigned char data)
{
    GPIOB->DATA |= (1 << 0);
    delay_us(1);
    LCD_SendNibble(data >> 4);
    LCD_SendNibble(data & 0x0F);
    delay_ms(1);
}
```

The only difference is RS: `&= ~(1 << 0)` makes it 0 for a command, `|= (1 << 0)` makes it 1 for a character. Each byte goes as its upper nibble (`>> 4`) and then its lower nibble (`& 0x0F`). The delays give the LCD time to finish.

**Step 8: Cursor and text**

```c
void LCD_SetCursor(unsigned char row, unsigned char col)
{
    LCD_Command((row == 0 ? 0x80 : 0xC0) + col);
    delay_ms(1);
}

void LCD_Print(char *str)
{
    while (*str)
        LCD_Data(*str++);
}
```

A cursor position is a command: `0x80 + col` on line 1 and `0xC0 + col` on line 2. `LCD_Print()` sends one character at a time until it reaches the `'\0'` that ends the string.
:::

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
