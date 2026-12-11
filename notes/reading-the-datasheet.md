---
title: "Reading the Datasheet"
short: "Reading the datasheet"
group: "Peripherals"
order: 1
description: "How to set up any TM4C123 peripheral from the datasheet: find the chapter, follow its Initialization and Configuration steps, look each register up, read its bit table, and turn the steps into C. Worked through for Timer0A."
outline: deep
---

# Reading the Datasheet

The [TM4C123GH6PM datasheet](/datasheets/tm4c123gh6pm.pdf) is 1,400 pages, but you never read it front to back. Every peripheral chapter has the same layout, and setting a peripheral up is always the same five steps. This page walks through them for a periodic timer, a module you already know from [Experiment 7](/experiments/exp7-timers), so you can check each step against working code.

The page links below open the site's copy of the datasheet at the right page. In the PDF, the printed page number at the bottom of each page is the same as the PDF page number.

## Every chapter has the same parts

| Part | What's in it | Read it when |
| --- | --- | --- |
| Introduction and block diagram | What the module can do | Choosing a module |
| Signal Description | Which pins the module uses | It drives or reads pins |
| Functional Description | How it works, mode by mode | You need to understand a mode or a formula |
| **Initialization and Configuration** | **The setup steps, in order** | **Always: start here** |
| Register Map | Every register, its offset, type and reset value, with page numbers | Finding a register |
| Register Descriptions | One page per register: the bit diagram and what each field does | Writing a value |

The chapters the experiments use:

| Module | Chapter starts | Initialization and Configuration |
| --- | --- | --- |
| GPIO | [p. 649](/datasheets/tm4c123gh6pm.pdf#page=649) | [10.3, p. 656](/datasheets/tm4c123gh6pm.pdf#page=656) |
| General-Purpose Timers | [p. 704](/datasheets/tm4c123gh6pm.pdf#page=704) | [11.4, p. 722](/datasheets/tm4c123gh6pm.pdf#page=722) |
| ADC | [p. 799](/datasheets/tm4c123gh6pm.pdf#page=799) | [13.4, p. 817](/datasheets/tm4c123gh6pm.pdf#page=817) |
| UART | [p. 893](/datasheets/tm4c123gh6pm.pdf#page=893) | [14.4, p. 902](/datasheets/tm4c123gh6pm.pdf#page=902) |
| SysTick | [3.1.1, p. 123](/datasheets/tm4c123gh6pm.pdf#page=123) | Steps inside 3.1.1 |
| Interrupt numbers (Table 2-9) | [p. 104](/datasheets/tm4c123gh6pm.pdf#page=104) | |
| Pins and alternate functions (Table 23-5) | [p. 1351](/datasheets/tm4c123gh6pm.pdf#page=1351) | |

Use the PDF's **bookmarks** (the sidebar in your PDF viewer) to jump to a chapter; searching for a register name like `GPTMTAILR` also works.

## The five steps

1. **Find the chapter** for the module.
2. **Read Initialization and Configuration.** It's a numbered list of register writes, in order. Find the subsection for your mode (periodic, one-shot, PWM, ...).
3. **Look each register up** in the Register Map: it gives the page of its description.
4. **Read the register's bit table**: which bits to write, and what each value means.
5. **Write one line of C per step**, with a comment naming the step.

## Worked example: Timer0A every 0.5 s

Goal: an interrupt every 0.5 s from Timer0, Timer A, in 32-bit periodic mode, at 50 MHz.

### Step 1–2: the chapter and its recipe

Chapter 11, General-Purpose Timers. Section [11.4](/datasheets/tm4c123gh6pm.pdf#page=722) starts with the clock: *"the appropriate TIMERn bit must be set in the RCGCTIMER"* register. Then **11.4.1 One-Shot/Periodic Timer Mode** lists eight steps. In short:

1. Clear `TnEN` in `GPTMCTL`: timer off while you change it.
2. Write `0x0000.0000` to `GPTMCFG`.
3. Set the `TnMR` field of `GPTMTnMR`: `0x1` one-shot, `0x2` periodic.
4. Optional extras in `GPTMTnMR` (count up, snapshot, ...).
5. Put the start value in `GPTMTnILR`.
6. For interrupts, set the bits in `GPTMIMR`.
7. Set `TnEN` in `GPTMCTL`: the timer starts.
8. Wait for the interrupt; clear the flag by writing 1 to `GPTMICR`.

`n` stands for A or B: we use Timer A, so `TnEN` is `TAEN` and `GPTMTnMR` is `GPTMTAMR`.

### Step 3: the Register Map

The [Timers Register Map](/datasheets/tm4c123gh6pm.pdf#page=726) (Table 11-12) lists each register with its type and page:

| Offset | Name | Type | Reset | Page |
| --- | --- | --- | --- | --- |
| 0x000 | GPTMCFG | RW | 0x0000.0000 | [727](/datasheets/tm4c123gh6pm.pdf#page=727) |
| 0x004 | GPTMTAMR | RW | 0x0000.0000 | [729](/datasheets/tm4c123gh6pm.pdf#page=729) |
| 0x00C | GPTMCTL | RW | 0x0000.0000 | [737](/datasheets/tm4c123gh6pm.pdf#page=737) |
| 0x018 | GPTMIMR | RW | 0x0000.0000 | [745](/datasheets/tm4c123gh6pm.pdf#page=745) |
| 0x024 | GPTMICR | W1C | 0x0000.0000 | [754](/datasheets/tm4c123gh6pm.pdf#page=754) |
| 0x028 | GPTMTAILR | RW | 0xFFFF.FFFF | [756](/datasheets/tm4c123gh6pm.pdf#page=756) |

### Step 4: a register page

Every register page has the same parts. For [GPTMTAMR](/datasheets/tm4c123gh6pm.pdf#page=729):

- **Title line:** *Register 2: GPTM Timer A Mode (GPTMTAMR), offset 0x004*.
- **Base addresses** of every copy of the module: Timer0 at `0x4003.0000`, Timer1 at `0x4003.1000`, ... The register's address is base + offset.
- **The bit diagram**, which looks like this:

| Bits | Field |
| --- | --- |
| 31–12 | reserved |
| 11 | TAPLO |
| 10 | TAMRSU |
| 9 | TAPWMIE |
| 8 | TAILD |
| 7 | TASNAPS |
| 6 | TAWOT |
| 5 | TAMIE |
| 4 | TACDIR |
| 3 | TAAMS |
| 2 | TACMR |
| 1–0 | TAMR |

- **The field table** below it: for each field, its bits, type, reset value and what every value means. `TAMR` (bits 1:0): `0x1` one-shot, `0x2` periodic, `0x3` capture. Everything else stays 0 for a plain periodic timer, so `TAMR = 0x2` is the whole register.

The **Type** column tells you how to write the register:

| Type | Means | Write it with |
| --- | --- | --- |
| RW | Read and write | `\|=` / `&= ~` for single bits; `=` when you set the whole register |
| RO | Read only: status you check | Never write |
| W1C | Write 1 to clear: a 1 clears that flag, a 0 does nothing | Plain `=` |
| WO | Write only: reads back 0 | Plain `=` |
| reserved | Unused bits | Leave them as they are: that's why most writes use `\|=` |

### Step 5: the code

The register names in C drop the module prefix: `GPTMTAILR` becomes `TIMER0->TAILR`, `GPIODIR` becomes `GPIOF->DIR`, `ADCACTSS` becomes `ADC0->ACTSS`, `UARTFR` becomes `UART0->FR`. System control registers keep their names under `SYSCTL->`.

```c
#include "TM4C123.h"

int main(void)
{
	SYSCTL->RCGCTIMER |= (1 << 0);                  // 11.4: clock to Timer0
	while ((SYSCTL->PRTIMER & (1 << 0)) == 0);      // Wait until it's ready

	TIMER0->CTL  &= ~(1 << 0);                      // Step 1: TAEN = 0, timer off
	TIMER0->CFG   = 0x0;                            // Step 2: 32-bit timer
	TIMER0->TAMR  = 0x2;                            // Step 3: TAMR = 0x2, periodic
	                                                // Step 4: nothing extra
	TIMER0->TAILR = 25000000 - 1;                   // Step 5: 0.5 s at 50 MHz
	TIMER0->ICR   = (1 << 0);                       // Clear an old time-out flag first
	TIMER0->IMR  |= (1 << 0);                       // Step 6: TATOIM, time-out interrupt
	NVIC_EnableIRQ(TIMER0A_IRQn);                   // Table 2-9: interrupt 19
	TIMER0->CTL  |= (1 << 0);                       // Step 7: TAEN = 1, start

	while (1)
	{
	}
}

void TIMER0A_Handler(void)                          // Step 8
{
	TIMER0->ICR = (1 << 0);                         // W1C: clear TATOCINT
	GPIOF->DATA ^= (1 << 2);                        // Toggle the blue LED (set up elsewhere)
}
```

The bit numbers come from the field tables: `TAEN` is bit 0 of `GPTMCTL`, `TATOIM` bit 0 of `GPTMIMR`, `TATOCINT` bit 0 of `GPTMICR`. The value 25,000,000 − 1 comes from [Timer Maths](./timer-maths).

### Two more things the recipe assumes

- **Interrupts need the NVIC too.** The module's `IMR` lets it raise an interrupt; the NVIC lets the processor take it. The number to enable is in [Table 2-9, p. 104](/datasheets/tm4c123gh6pm.pdf#page=104): Timer0A is 19, UART0 5, ADC0 Sequencer 3 is 17, GPIO Port F 30. `TM4C123.h` names them (`TIMER0A_IRQn`), and the handler name comes from the startup file (`TIMER0A_Handler`).
- **Pins need GPIO setup.** When a module drives a pin (UART, PWM, I2C), the recipe says "configure the GPIO": find the pin and its `PCTL` value in [Table 23-5, p. 1351](/datasheets/tm4c123gh6pm.pdf#page=1351), then set `AFSEL`, `PCTL` and `DEN` for that pin. The [UART driver in Experiment 10](/experiments/exp10-uart) does this for PA0 and PA1.

## Common traps

::: details Writing a register before its clock is on
Every module's registers ignore writes, or cause a fault, until its bit in `RCGCxxx` is set and `PRxxx` says it's ready. That's the first line of every init.
:::

::: details Changing a module while it runs
Many registers say *"should only be changed when the TnEN bit is cleared"* (see `GPTMCFG`, [p. 727](/datasheets/tm4c123gh6pm.pdf#page=727)). The recipe's step 1 turns the module off for that reason.
:::

::: details Using the wrong copy of a register
Timer A and Timer B, Sequencer 0 and Sequencer 3, UART0 and UART1 have separate registers with almost the same names. `GPTMTAILR` is Timer A, `GPTMTBILR` Timer B. Check the letter or number.
:::

::: details Reading the reset value as a hint
The reset value is what the register holds after power-up, not the value you need. `GPTMTAILR` resets to `0xFFFF.FFFF`; you still set it.
:::

## Check yourself

<PrelabQuiz id="note-datasheet" title="Five questions on the datasheet">

1. You need to set up a module you haven't used before. Which part of its chapter do you start with?
   - [ ] The Register Map
   - [ ] The block diagram
   - [x] Initialization and Configuration
   - [ ] The first register description
   > It lists the register writes in order. The Register Map and the descriptions are where you look each one up.

2. A register's type is W1C. How do you clear bit 0?
   - [ ] `REG &= ~(1 << 0);`
   - [x] `REG = (1 << 0);`
   - [ ] `REG |= (1 << 0);` is the only safe way
   - [ ] You can't: it's read only
   > Write 1 to clear: a 1 clears that flag and a 0 does nothing, so a plain `=` clears only bit 0.

3. How is the datasheet's `GPTMTAILR` written in C for Timer1?
   - [ ] `GPTM1->TAILR`
   - [x] `TIMER1->TAILR`
   - [ ] `TIMER1->GPTMTAILR`
   - [ ] `SYSCTL->TAILR1`
   > The C names drop the module prefix (`GPTM`) and use the module's copy: `TIMER0` to `TIMER5`.

4. Where do you find a module's interrupt number for the NVIC?
   - [ ] In its Register Map
   - [x] In Table 2-9, Interrupts
   - [ ] In the `IMR` register's description
   - [ ] In Table 23-5, pins and alternate functions
   > Table 2-9 on page 104 lists every interrupt: Timer0A is 19, UART0 5, GPIO Port F 30.

5. What should your code do with **reserved** bits?
   - [ ] Write 0 to them at start-up
   - [ ] Write 1 to them at start-up
   - [x] Leave them as they are
   - [ ] Use them for your own flags
   > Change only your own bits with `|=` and `&= ~`, and the reserved bits keep their values.

</PrelabQuiz>
