---
title: "Microcontroller Architecture and GPIO Output"
short: "GPIO Output"
description: "This experiment introduces the TM4C123 microcontroller architecture and digital I/O interfacing through GPIO ports."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.5"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=649"
preview: "/preview/exp5-gpio-output"
part: "Part 2: TM4C123 LaunchPad"
---

# Microcontroller Architecture and GPIO Output

This experiment introduces the TM4C123 microcontroller architecture and digital I/O interfacing through GPIO ports. You will explore the internal structure including the ARM Cortex-M4 core, memory regions, and peripheral interconnect, then write Assembly programs to control the on-board LEDs connected to PORTF. By the end of this lab, you will understand how peripheral registers are memory-mapped, be able to initialize and configure GPIO ports, and control external hardware through register manipulation—forming the foundation for subsequent experiments with interrupts, timers, and analog peripherals.

## Objectives

- Identify the main components and subsystems of the TM4C123 microcontroller and understand their roles within an embedded system.
- Recognize the organization of the ARM Cortex-M4 core, memory map, and peripheral buses.
- Understand the role of core peripherals including NVIC, SysTick, and System Control Block (SCB).
- Configure and control digital output pins using the General-Purpose Input/Output (GPIO) module.
- Write Assembly programs to drive on-board LEDs through direct register access.
- Relate register operations to physical hardware behavior and verify functionality through observation on the LaunchPad board.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in [Chapter 5 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.5).

- **Registers are memory addresses.** Each port has a base address (Port F: `0x40025000`), and each register sits at a fixed offset from it. You read and write them with `LDR` and `STR`.
- **Port F on the LaunchPad:** red LED PF1, blue PF2, green PF3 (write 1 to turn on). SW1 is PF4 and SW2 is PF0 (they read 0 when pressed).
- **Setup, in order:**
  1. Clock on: set bit 5 (Port F) in `RCGCGPIO` (`0x400FE608`), then wait a few cycles.
  2. Direction: set the LED bits in `GPIODIR` (`0x40025400`), 1 = output.
  3. Digital on: set the same bits in `GPIODEN` (`0x4002551C`).
- **Writing the pins:** `GPIODATA` uses address masking: base + (mask << 2) changes only the pins in the mask. PF1 alone is `0x40025000 + (0x02 << 2) = 0x40025008`. PF1 to PF3 is `0x40025038`.
- **Delays** in this experiment are a loop counting a register down to 0. 1,000,000 loops is about 60 ms at 50 MHz.
:::

## Examples

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, and make sure its blinking-LED test works.
:::

### Example 1: Simple LED Blink

This example initializes Port F and toggles the Red LED (PF1) on and off using address masking with a software delay.

Address Masking for PF1:
```
0x40025000 + (0x02 << 2) = 0x40025008
```

::: code-group
<<< @/snippets/gpio/example1.asm{asm} [main.s]
<<< @/snippets/gpio/example1_defines.asm{asm} [main_equ.s]
:::

### Example 2: Cycle Through RGB Colors

This example extends the previous one by cycling through RGB LED colors (Red, Blue, Green) using a software delay.

Address Masking for PF1, PF2, PF3:
```
0x40025000 + ((0x02 | 0x04 | 0x08) << 2) = 0x40025038
```

::: code-group
<<< @/snippets/gpio/example2.asm{asm} [main.s]
<<< @/snippets/gpio/example2_defines.asm{asm} [main_equ.s]
:::

<Checklist id="examples" title="Examples checklist">

- Does Example 1 blink the red LED?
- Can you work out the masked address `0x40025008` for PF1 yourself?
- Does Example 2 cycle through red, blue and green?
- In Peripherals, System Viewer, GPIOF, did you see `DATA` change with each colour?

</Checklist>

## Lab work
### Lab work 1: Adjust the Blink Rate

Modify the delay routine in **Example 1** to change the blinking speed of the Red LED. Experiment with different delay values until the LED blinks at approximately **1 Hz** (about one second ON and one second OFF).

### Lab work 2: Cycle Through Multiple Colors

Expand **Example 2** to include additional colors by combining the Red, Green, and Blue LEDs. Create a program that automatically cycles through all color combinations listed in the LED color table of the lab manual.

*Hint:* Use a loop to step through the color sequence repeatedly instead of writing separate code for each color.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: does the red LED blink at about 1 Hz, one second on and one second off?
- Lab work 2: does your program cycle through every colour combination in the table?
- Did you use a loop over the colours instead of repeating the code for each one?
- Can you say why a write to the masked address changes only the selected pins?

</Checklist>
