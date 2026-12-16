---
title: "Microcontroller Architecture and GPIO Output"
short: "GPIO Output"
description: "This experiment introduces the TM4C123 microcontroller architecture and digital I/O interfacing through GPIO ports."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.5"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=649"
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

**Lab Notes for this experiment:** [Bit operations](/notes/bit-operations), [Macros and hacks](/notes/macros-and-hacks), [Reading the datasheet](/notes/reading-the-datasheet), [Breadboard wiring](/notes/breadboard).

### Pre-lab quiz

Answer these before the lab. Everything you need is in the box above.

<PrelabQuiz id="exp5" title="Before the lab">

1. How does an Assembly program read or write a GPIO register?
   - [x] With `LDR` and `STR` at the register's memory address
   - [ ] With special `IN` and `OUT` instructions
   - [ ] By moving the value into `R13`
   - [ ] Through the NVIC
   > Peripheral registers are memory-mapped: each one has an address, so the normal load and store instructions reach it.

2. Which pin drives the red LED on the LaunchPad?
   - [ ] PF0
   - [x] PF1
   - [ ] PF3
   - [ ] PF4
   > Red is PF1, blue PF2, green PF3. PF0 and PF4 are the two switches.

3. What must happen before any other Port F register can be used?
   - [ ] Set the LED bits in `GPIODIR`
   - [ ] Write 0 to `GPIODATA`
   - [x] Set bit 5 in `RCGCGPIO` to turn on Port F's clock
   - [ ] Set the LED bits in `GPIODEN`
   > A port without its clock ignores every access. Port F is bit 5 of `RCGCGPIO`, and the clock needs a few cycles to start.

4. Writing 1 to a bit of `GPIODIR` makes that pin:
   - [x] An output
   - [ ] An input
   - [ ] An analog pin
   - [ ] Turned off
   > In `GPIODIR`, 1 = output and 0 = input. The LEDs need outputs.

5. Your code turns on the clock and sets `GPIODIR`, but the LED never lights. Which setup step is missing?
   - [ ] Setting bit 5 in `RCGCGPIO` again
   - [x] Setting the LED bits in `GPIODEN`
   - [ ] Clearing `GPIODIR`
   - [ ] Writing the port base address to `R0`
   > A pin stays disconnected from the digital circuits until its `GPIODEN` bit is 1.

6. Which address changes only PF1 when you write to it?
   - [ ] `0x40025002`
   - [ ] `0x40025004`
   - [x] `0x40025008`
   - [ ] `0x40025038`
   > Address masking: base + (mask << 2). The mask for PF1 is `0x02`, and `0x02 << 2 = 0x08`. `0x40025038` covers PF1 to PF3.

7. You store `0x0E` at address `0x40025038`. What do you see?
   - [ ] Only the red LED turns on
   - [x] Red, blue and green all turn on, so the LED looks white
   - [ ] Nothing, because `0x0E` is outside the mask
   - [ ] The switches stop working
   > `0x038` is the mask `0x0E` (PF1 to PF3) shifted left by 2, and `0x0E` sets bits 1, 2 and 3: all three LEDs on.

</PrelabQuiz>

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
:::

::: details Code explanation
**Step 1: Name the addresses and bits**

```asm
RCGCGPIO    EQU     0x400FE608
GPIOF_DIR   EQU     0x40025400
GPIOF_DEN   EQU     0x4002551C
GPIOF_PF1   EQU     0x40025008

PORTF       EQU     (1 << 5)
RED         EQU     (1 << 1)
DELAY_COUNT EQU     1000000
```

`EQU` gives a number a name and takes no memory: the assembler puts the number wherever the name is used. The first four are register addresses, the rest are bits and the delay count. `GPIOF_PF1` is the masked `DATA` address, `0x40025000 + (0x02 << 2)`: a write there changes PF1 only.

**Step 2: Turn on Port F's clock**

```asm
LDR     R1, =RCGCGPIO
LDR     R0, [R1]
ORR     R0, R0, #PORTF
STR     R0, [R1]
NOP
NOP
```

`RCGCGPIO` has one bit per port, and a port's registers can't be used until its bit is 1. The three lines are a read-modify-write: `LDR R0, [R1]` reads the register, `ORR` sets the `PORTF` bit (bit 5) without touching the other ports, and `STR` writes it back. The two `NOP`s give the clock a few cycles to start.

**Step 3: Make PF1 a digital output**

```asm
LDR     R1, =GPIOF_DIR
LDR     R0, [R1]
ORR     R0, R0, #RED
STR     R0, [R1]

LDR     R1, =GPIOF_DEN
LDR     R0, [R1]
ORR     R0, R0, #RED
STR     R0, [R1]
```

The same read-modify-write, twice: the `RED` bit in `GPIOF_DIR` makes PF1 an output, and the same bit in `GPIOF_DEN` turns on its digital function.

**Step 4: Turn the LED on, then wait**

```asm
        LDR     R1, =GPIOF_PF1
loop
        MOV     R0, #RED
        STR     R0, [R1]
        LDR     R0, =DELAY_COUNT
        BL      DELAY
```

`R1` holds the masked address `GPIOF_PF1`. `MOV R0, #RED` and `STR` drive PF1 high. `BL DELAY` calls the delay with the count in `R0`, and saves the way back in `LR`.

**Step 5: Turn it off, wait, and repeat**

```asm
MOV     R0, #0
STR     R0, [R1]
LDR     R0, =DELAY_COUNT
BL      DELAY

B       loop
```

Writing `0` drives PF1 low. After the same delay, `B loop` jumps back to Step 4, forever.

**Step 6: The delay**

```asm
DELAY   PROC
        SUBS    R0, R0, #1
        BNE     DELAY
        BX      LR
        ENDP
```

`SUBS` subtracts 1 from `R0` and sets the flags, and `BNE` loops until `R0` reaches 0. `BX LR` returns to the caller. One pass is about 3 clock cycles, so 1,000,000 passes take about 60 ms at 50 MHz.
:::

### Example 2: Cycle Through RGB Colors

This example extends the previous one by cycling through RGB LED colors (Red, Blue, Green) using a software delay.

Address Masking for PF1, PF2, PF3:
```
0x40025000 + ((0x02 | 0x04 | 0x08) << 2) = 0x40025038
```

::: code-group
<<< @/snippets/gpio/example2.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: Name the addresses and bits**

```asm
GPIOF_RGB   EQU     0x40025038

RED         EQU     (1 << 1)
BLUE        EQU     (1 << 2)
GREEN       EQU     (1 << 3)
RGB_PINS    EQU     (RED + BLUE + GREEN)
DELAY_COUNT EQU     10000000
```

`RCGCGPIO`, `GPIOF_DIR`, `GPIOF_DEN` and `PORTF` are the same as in Example 1. `GPIOF_RGB` is the masked address `0x40025000 + (0x0E << 2)`: the mask `0x0E` covers PF1, PF2 and PF3, so a write there changes the three LED pins and nothing else. `RGB_PINS` is the three LED bits together, `0x0E`.

**Step 2: Set up Port F, then point `R1` at the three LEDs**

```asm
__main  PROC
        BL      PF_Init
        LDR     R1, =GPIOF_RGB
```

`BL PF_Init` calls the setup procedure (Step 5). `R1` gets the masked address `GPIOF_RGB`.

**Step 3: Red, then wait**

```asm
MOV     R0, #RED
STR     R0, [R1]
LDR     R0, =DELAY_COUNT
BL      DELAY
```

Writing `RED` turns PF1 on and PF2 and PF3 off in a single write, because all three pins are in the mask. 10,000,000 delay passes are about 0.6 s.

**Step 4: Blue, green, and round again**

```asm
MOV     R0, #BLUE
STR     R0, [R1]
LDR     R0, =DELAY_COUNT
BL      DELAY

MOV     R0, #GREEN
STR     R0, [R1]
LDR     R0, =DELAY_COUNT
BL      DELAY
B       loop
```

The same with `BLUE` and `GREEN`. `B loop` goes back to red. `DELAY` is the same procedure as in Example 1.

**Step 5: `PF_Init`, the Port F setup**

```asm
PF_Init PROC
        LDR     R1, =RCGCGPIO
        LDR     R0, [R1]
        ORR     R0, R0, #PORTF
        STR     R0, [R1]
        NOP
        NOP
        LDR     R1, =GPIOF_DIR
        LDR     R0, [R1]
        ORR     R0, R0, #RGB_PINS
        STR     R0, [R1]

        LDR     R1, =GPIOF_DEN
        LDR     R0, [R1]
        ORR     R0, R0, #RGB_PINS
        STR     R0, [R1]
        BX      LR
        ENDP
```

The clock lines are Example 1's. `ORR R0, R0, #RGB_PINS` sets bits 1, 2 and 3 at once, so all three LED pins become digital outputs. `BX LR` returns to `__main`.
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
