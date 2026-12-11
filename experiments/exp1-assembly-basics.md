---
title: "Assembly Basics and Program Structure"
short: "Assembly Basics"
description: "This experiment introduces ARM Cortex-M4 assembly programming fundamentals, including register architecture, status flags, and memory organization."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.1"
part: "Part 1: ARM Assembly"
---

# Assembly Basics and Program Structure

This experiment introduces ARM Cortex-M4 assembly programming fundamentals, including register architecture, status flags, and memory organization. You will build minimal startup code with a vector table and Reset_Handler, practice data-movement and arithmetic instructions while tracking their effect on the condition flags, and use the Keil µVision5 debugger to single-step through code while inspecting registers and memory. By the end of this lab, you will understand the core building blocks of ARM assembly programming and be able to write, assemble, and debug low-level embedded code.

## Objectives

- Identify the main components of the ARM Cortex-M4 architecture, including general-purpose registers, stack pointer, link register, program counter, and program status register (xPSR).
- Write, assemble, and debug a minimal ARM assembly program containing a vector table and `Reset_Handler`.
- Use core data-movement (`MOV`, `MOVW`, `MOVT`) and arithmetic (`ADD`, `SUB`) instructions to manipulate register data.
- Predict how the condition flags (N, Z, C, V) change after arithmetic instructions with the `S` suffix (e.g., `ADDS`, `SUBS`).
- Debug assembly programs in **Keil uVision5** using breakpoints, single-stepping, and register/memory inspection to analyze instruction effects.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with the memory map and every directive, is in [Chapter 1 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.1).

- **Registers:** R0 to R12 are general purpose. SP (R13) is the stack pointer, LR (R14) holds return addresses, PC (R15) points at the next instruction. All are 32 bits. xPSR holds the flags N, Z, C and V.
- **Program shape:** every program has a vector table (`__Vectors`: the initial SP, then the address of `Reset_Handler`), a code area with `ENTRY`, and a `STOP B STOP` loop at the end. The template is in the [Assembly Project](/setup/assembly-project) guide. Labels start in the first column; instructions and directives are indented.
- **Loading constants:**
  - `MOV` takes a small or 16-bit value.
  - `MOVT` writes the upper 16 bits and keeps the lower 16.
  - `MOV32` (a pseudo-instruction, becomes `MOVW` + `MOVT`) and `LDR Rd, =value` load any 32-bit value.
- **Flags change only with the `S` suffix** (`ADDS`, `SUBS`). `ADD` and `SUB` leave them alone.
  - **Z** = 1 when the result is 0. **N** = bit 31 of the result.
  - **C** on an add: carry out of bit 31. On a subtract: 1 when no borrow was needed (`Rn` ≥ `Op2`, unsigned).
  - **V** (signed overflow): two operands of the same sign give a result of the opposite sign.
- **Memory:** flash at `0x00000000`, SRAM at `0x20000000`, peripherals at `0x40000000`. `READWRITE` data is not initialized in these projects: reserve it with `SPACE` and write it before reading. Constants go in a `READONLY` area.
:::

**Lab Notes for this experiment:** [Assembly cheat sheet](/notes/assembly), [Debugging in Keil](/notes/debugging).

## Example: Simple Arithmetic Operations and Flag Manipulation

::: info Setting up the project
This experiment is written in assembly and runs in Keil's simulator. If you haven't made a project yet, follow the [Assembly Project](/setup/assembly-project) guide first.
:::

This example loads constants in four different ways, then adds and subtracts with and without the `S` suffix. Single-step it with the Registers window open and replace every `?` in the comments with what you see.

::: code-group
<<< @/snippets/assembly/exp1/example1.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: Small and 16-bit constants**

```asm
MOV     R2, #0x01
MOV     R5, #0x3210
MOVT    R5, #0x7654
```

`MOV` fits a constant into the instruction itself. `MOV R5, #0x3210` sets the lower half of R5 and clears the upper half. `MOVT` then writes `0x7654` into the upper half without touching the lower one, so R5 ends up as `0x76543210`.

**Step 2: Full 32-bit constants**

```asm
MOV32   R6, #0x87654321
LDR     R7, =0x87654321
```

Both lines give the same value. `MOV32` is not a real instruction: the assembler turns it into `MOVW` and `MOVT`. `LDR R7, =...` stores the constant in a literal pool next to the code and loads it from there. Compare the two in the Disassembly window.

**Step 3: Add without and with flags**

```asm
MOV     R2, #0x02
MOV     R3, #0x03
ADD     R1, R2, R3
MOV32   R3, #0xFFFFFFFF
ADDS    R1, R2, R3
SUBS    R1, R2, R3
```

`ADD` computes 5 and leaves the flags as they were. `0xFFFFFFFF` is -1 as a signed number and the largest value as an unsigned one, so `2 + 0xFFFFFFFF` carries out of bit 31. Use the C and V rules in the box above to predict the flags of `ADDS` and `SUBS` before you step over them.

**Step 4: The same add, with and without S**

```asm
MOV     R4, #0xFF
ADD     R1, R2, R4
ADDS    R1, R2, R4
```

The two adds give the same R1. Only the second updates xPSR, so the flags left by `SUBS` stay visible until `ADDS` runs.

**Step 5: Overflow, zero and negative**

```asm
MOV32   R2, #0x7FFFFFFF
MOV32   R3, #0x7FFFFFFF
ADDS    R1, R2, R3
MOV     R2, #1
SUBS    R1, R2, #1
SUBS    R1, R2, #2
```

`0x7FFFFFFF` is the largest positive signed number, so adding it to itself wraps into a negative result and sets V. `1 - 1` sets Z, and `1 - 2` gives `0xFFFFFFFF` with N set. `STOP B STOP` then keeps the processor in place.
:::

<Checklist id="examples" title="Example checklist">

- Did you single-step the example and fill in every `R = ?` comment from the Registers window?
- Did you see `MOV` and `MOVT` build `0x76543210` in R5, one half at a time?
- After an `ADDS`, did you read N, Z, C and V in xPSR, and see that `ADD` without S leaves them unchanged?
- Did you see the V flag set when two large positive numbers overflow, and Z set on a zero result?
- Can you say the difference between C (unsigned carry) and V (signed overflow)?

</Checklist>

## Lab work
### Lab work 1: Predict the Flags

For each operation below, write down the result in hex and the four flags N, Z, C and V on paper first. Then load the operands with `MOV32`, run the instruction in Keil, and compare.

| # | Instruction | R2 | R3 |
|:-:|:---|:---|:---|
| 1 | `ADDS R1, R2, R3` | `0x7FFFFFFF` | `0x00000001` |
| 2 | `ADDS R1, R2, R3` | `0xFFFFFFFF` | `0x00000001` |
| 3 | `SUBS R1, R2, R3` | `0x00000005` | `0x00000007` |
| 4 | `SUBS R1, R2, R3` | `0x80000000` | `0x00000001` |
| 5 | `SUBS R1, R2, R3` | `0x00000007` | `0x00000007` |

*Hint:* for each row, ask two questions: does the unsigned result fit in 32 bits (C), and does the signed result fit (V)? For a subtract, C = 1 means no borrow.

### Lab work 2: Which Constants Fit in MOV?

Try to load each value below with a plain `MOV R0, #value`:

- `0x000000FF`
- `0x0000FF00`
- `0xFFFFFF00`
- `0x12345678`

Build the program after each one. For every value that assembles, open the Disassembly window and write down the instruction the assembler actually produced. For any value it rejects, load it with `MOV32` or `LDR R0, =value` instead.

*Hint:* the assembler may swap your `MOV` for a different instruction that gives the same result.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: did you write down all five predictions before running them?
- Do your predicted results and flags match the Registers window for every row? If one doesn't, can you say which rule you got wrong?
- Lab work 2: which of the four values did `MOV` accept, and which did the assembler reject?
- Did you find a value where the Disassembly window shows a different instruction from the one you wrote?

</Checklist>
