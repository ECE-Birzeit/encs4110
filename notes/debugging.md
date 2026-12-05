---
title: "Debugging in Keil"
short: "Debugging in Keil"
group: "Reference and tools"
order: 4
description: "Find out what the program is really doing: breakpoints that stop only when it matters, live variables and registers, checking that an interrupt fires, and tracking down a HardFault."
outline: deep
---

# Debugging in Keil

When a program doesn't work, don't change code and hope. Stop the board, look at what it's actually doing, and compare that with what you expected. The step keys (<kbd>F10</kbd>, <kbd>F11</kbd>, <kbd>F5</kbd>, <kbd>F9</kbd>) are in the [Assembly Project guide](/setup/assembly-project#the-controls-you-ll-use-every-lab), and starting a debug session on the board is in the [Tiva LaunchPad Project guide](/setup/tiva-project#step-9-debug-on-the-board). This page is about using them to find a bug.

## The method

1. **Say what should happen**, as precisely as you can: "after pressing SW1, `count` goes up by 1 and the red LED toggles".
2. **Find the first place it goes wrong.** Put a breakpoint halfway, check the values there. Right? The bug is later. Wrong? It's earlier. Halve again.
3. **Look before you fix.** Read the register or variable. A bit that's 0 when it should be 1 tells you exactly which line to look at.

Most lab bugs are one of a handful; the [symptom table](#symptoms-and-where-to-look) at the end goes straight to them.

## Before you start: turn optimisation off

At higher optimisation levels the compiler moves, merges and removes code. Stepping jumps around, breakpoints land on the wrong line, and the Watch window shows `<not in scope>` or stale values. While debugging, set **Options for Target → C/C++ (AC6) → Optimization** to **-O0**.

<Screenshot src="debug/01-optimization-o0.png" alt="Options for Target, C/C++ (AC6) tab with Optimization set to -O0">
Options for Target, C/C++ (AC6) tab, with the Optimization drop-down open and -O0 selected. Highlight the drop-down.
</Screenshot>

## Breakpoints that stop only when it matters

A breakpoint inside a loop that runs a million times is useless if the bug shows up on the 500th round. A **conditional breakpoint** stops only when an expression is true:

1. **Debug → Breakpoints...** (<kbd>Ctrl</kbd>+<kbd>B</kbd>).
2. In **Expression**, type a condition on a global variable, such as `count == 500` or `state == 2`.
3. Click **Define**, then run with <kbd>F5</kbd>.

<Screenshot src="debug/02-breakpoint-dialog.png" alt="Breakpoints dialog with the expression count == 500 defined">
The Debug → Breakpoints dialog with "count == 500" typed in the Expression box and listed under Current Breakpoints. Highlight the Expression box and the Define button.
</Screenshot>

Other ways to stop in the right place:

- **Run to cursor** (<kbd>Ctrl</kbd>+<kbd>F10</kbd>): click a line and run until it. No breakpoint left behind.
- **Step Out** (<kbd>Ctrl</kbd>+<kbd>F11</kbd>): you stepped into a function you trust; finish it and stop back in the caller.
- **Stop** while it runs: the yellow arrow shows where the program is right now. If it's always in the same small loop, that's where it's stuck.

## Watch variables while the program runs

**View → Watch Windows → Watch 1**, then type a variable name. By default the values update only when the program stops. To see them change live, turn on **View → Periodic Window Update**.

<Screenshot src="debug/03-watch-live.png" alt="Watch 1 window with count and state updating while the program runs">
Watch 1 docked at the bottom with "count", "state" and "ms" listed, the program running (the Run button greyed out), and the View menu open with Periodic Window Update ticked.
</Screenshot>

- Watch works best with **global** or `static` variables. A local variable shows only while the program is stopped inside its function.
- Right-click a value and untick **Hexadecimal Display** to see decimal.
- You can type a new value into the Value column and press <kbd>Enter</kbd> to test "what if `state` were 3?" without rebuilding.
- **View → Call Stack Window** shows which function called which to get here, and the local variables of each.

::: warning A variable that never changes
If `ms` stays 0 in the Watch window while SysTick is running, check that it's `volatile` and that the handler name is exactly `SysTick_Handler`. See [Interrupts done right](/notes/interrupts).
:::

## Check the hardware registers

Most "the code is right but nothing happens" bugs are a register bit that isn't what you think. **Peripherals → System Viewer → GPIOF** (or `TIMER1`, `ADC0`, `UART0`, ...) shows every register and every bit, with names.

<Screenshot src="debug/04-system-viewer-bits.png" alt="System Viewer for GPIOF with the DEN register expanded into its bits">
Peripherals → System Viewer → GPIOF with the DEN register expanded into individual bits, bit 1 and bit 4 ticked. Highlight the expanded DEN row.
</Screenshot>

1. Step over your setup code (<kbd>F10</kbd>) line by line and watch the bits change.
2. After setup, check each register against what the experiment says: `DIR`, `DEN`, `PUR`, `AFSEL`, `PCTL`, `IM`, ...
3. A register that stays 0 no matter what you write usually means **its clock isn't on**: check `SYSCTL` → `RCGCGPIO` (or `RCGCTIMER`, `RCGCADC`, ...).

You can also click a bit to change it. Ticking `DATA` bit 1 should light the red LED: if it does, the wiring and setup are fine and the bug is in your logic.

::: tip Peripherals only shows "Core Peripherals"?
The System Viewer file is missing. Follow [Generate the System Viewer file](/setup/keil#generate-the-system-viewer-file).
:::

## Is my interrupt firing?

Put a breakpoint on the first line of the handler and run.

| What happens | Meaning | Look at |
| --- | --- | --- |
| It stops in the handler | The interrupt works. The bug is in what the handler does, or in `main`. | Step through the handler. |
| It never stops | The interrupt isn't reaching the CPU. | The [four-step checklist](/notes/interrupts#the-checklist-for-every-interrupt): `IM`, NVIC, handler name, flag. In System Viewer, check the peripheral's `RIS` (raw flag): set means the event happened but is masked. |
| It stops again immediately every time | The flag isn't cleared. | The `ICR` write in the handler. |
| Pressing **Stop** lands in `Default_Handler` | The handler name is misspelt, so the interrupt went to the default endless loop. | Compare the name with the startup file's vector table. |

<Screenshot src="debug/05-default-handler.png" alt="Debugger stopped in Default_Handler in startup_TM4C123.s">
The debugger stopped with the yellow arrow on the "B ." line of Default_Handler inside startup_TM4C123.s. Highlight the arrow and the label.
</Screenshot>

## HardFault: the program crashed

When the CPU tries something impossible, it jumps to `HardFault_Handler`, an endless loop in the startup file. The board looks frozen; pressing **Stop** shows the yellow arrow on `B .` under `HardFault_Handler`.

<Screenshot src="debug/06-hardfault.png" alt="Debugger stopped in HardFault_Handler with the Call Stack window open">
The debugger stopped in HardFault_Handler in startup_TM4C123.s, with View → Call Stack Window open below it.
</Screenshot>

**The usual causes, most common first:**

1. **Touching a peripheral before its clock is on**, or before it's ready. Writing `GPIOF->DIR` before `RCGCGPIO` bit 5 is set, or right after it without waiting on `PRGPIO`.
2. **A bad pointer**: an uninitialised pointer, or a pointer to an address that doesn't exist.
3. **Writing past the end of an array**, which can overwrite the return address on the stack, so the crash happens later, when the function returns.
4. **A stack overflow**: a very large local array, or a function that calls itself forever.

**Finding the line:**

- **Peripherals → Core Peripherals → Fault Reports** shows which kind of fault happened. If **BFARVALID** is ticked, **BFAR** holds the address the program tried to use. An address like `0x400253FC` (`0x400...`) is a peripheral register: its clock is off.
- Put a breakpoint after each block of setup code and run. The last breakpoint reached before the fault brackets the line.

<Screenshot src="debug/07-fault-reports.png" alt="Fault Reports dialog showing a bus fault with BFAR valid">
Peripherals → Core Peripherals → Fault Reports after a fault caused by writing GPIOF before enabling its clock: Bus Fault tab with PRECISERR and BFARVALID ticked and BFAR showing a 0x40025... address.
</Screenshot>

## When stepping hides the bug

Some bugs disappear the moment you step, because stepping changes the timing:

- **Switch bounce** never shows while stepping: the contacts settle long before your next key press. If a button counts twice when running but once when stepping, it's bounce: see [Debouncing with SysTick](/notes/debouncing).
- **Delay loops** look fine stepped but are optimised away at `-O2`: the counter needs `volatile`.
- **Waiting on hardware** (`while ((ADC0->RIS & 8) == 0);`) works stepped because the conversion finished long ago. Running, a missing start command hangs there forever.

For these, let it run and look at the result instead: a breakpoint after the event, a Watch value with Periodic Window Update, or an LED that you toggle at the point in question. From Experiment 10 on, printing over UART to PuTTY is the easiest way to see what happens while running.

## Symptoms and where to look

| Symptom | Most likely | Check |
| --- | --- | --- |
| Nothing happens at all | Clock not on, `DEN` not set, or wrong pin | System Viewer: `RCGCGPIO`, `DIR`, `DEN` |
| Program seems frozen | Stuck in a wait loop, `Default_Handler` or `HardFault_Handler` | Press **Stop**, see where the arrow is |
| Works once, then never again | Interrupt flag not cleared, or a state variable not reset | The `ICR` write; the Watch window |
| Works stepping, not running | Timing: bounce, missing `volatile`, delay optimised away | [When stepping hides the bug](#when-stepping-hides-the-bug) |
| Variable shows `<not in scope>` | Local variable, or optimisation on | Make it global; set `-O0` |
| A whole port stopped working | A plain `=` wiped other bits of a shared register | Look for `DEN =`, `DIR =` instead of `\|=` |
| Wrong number on the LCD or terminal | Integer division, overflow, or the format | [Printing numbers](/notes/printing-numbers) |
| PF0 (SW2) never reads pressed | PF0 is locked | Unlock it with `LOCK` and `CR` before setting it up |
