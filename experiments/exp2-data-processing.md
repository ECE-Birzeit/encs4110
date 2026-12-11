---
title: "Data Processing and Memory Operations"
short: "Data Processing and Memory"
description: "This experiment develops fluency with the ARM Cortex-M4 instruction set for data manipulation and memory access."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.2"
part: "Part 1: ARM Assembly"
---

# Data Processing and Memory Operations

This experiment develops fluency with the ARM Cortex-M4 instruction set for data manipulation and memory access. You will practice arithmetic, logical, and shift/rotate instructions, apply various addressing modes for load/store operations, and define data structures with assembler directives. By the end of this lab, you will be able to write assembly routines that perform register-level computation and structured memory access, providing the foundation for flow control and procedure calls in later experiments.

## Objectives

- Perform arithmetic, logical, and shift/rotate operations using data-processing instructions (including `Operand2` with the barrel shifter).
- Move data between registers and memory using load/store instructions with immediate, register-offset, and pre-/post-indexed addressing modes.
- Declare and initialize data objects (arrays, strings, buffers) with assembler directives, and use pointers to access and modify them.
- Trace how instructions affect registers and xPSR flags using the **Keil uVision5** debugger (breakpoints, single-step, register/memory views).

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with the instruction tables and every addressing mode, is in [Chapter 2 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.2).

- **Format:** `OPCODE{S} Rd, Rn, Operand2`. `Operand2` is a register, an immediate, or a shifted register.
- **Arithmetic:** `ADD`, `SUB`, `RSB` (reverse: `Operand2 - Rn`), `MUL` (low 32 bits), `MLA`/`MLS` (multiply, then add or subtract), `UDIV`/`SDIV`. Division truncates; use `SDIV` for signed numbers.
- **Bits, with a mask:** `ORR` sets the mask bits, `BIC` clears them, `EOR` toggles them, `AND` keeps only them. `MVN` inverts every bit.
- **Shifts:** `LSL` and `LSR` fill with zeros, `ASR` copies the sign bit, `ROR` rotates. The barrel shifter shifts the last operand for free: `ADD R0, R0, R0, LSL #1` is `R0 * 3`.
- **Load/store:** only registers do arithmetic, so data is loaded first and stored after. `LDR`/`STR` move a word, `LDRB`/`STRB` a byte, `LDRH`/`STRH` a halfword.
- **Address or value:** `LDR R0, =label` puts the address of `label` in R0. `LDR R0, label` puts the word stored at `label` in R0.
- **Data:** `DCD` (words), `DCW` (halfwords) and `DCB` (bytes, strings) in a `READONLY` area; `SPACE n` reserves n bytes in a `READWRITE` area. Word `i` of an array is at `base + 4*i`.
- **Addressing modes:**
  - `[R1, #4]`: address R1 + 4; R1 doesn't change.
  - `[R1, #4]!` (pre-indexed): R1 = R1 + 4 first, then the access.
  - `[R1], #4` (post-indexed): the access at R1, then R1 = R1 + 4.
  - `[R1, R2]`: address R1 + R2. `[R1, R2, LSL #2]` scales an index into a word offset.
:::

**Lab Notes for this experiment:** [Assembly cheat sheet](/notes/assembly), [Bit operations](/notes/bit-operations).

## Examples

::: info Setting up the project
This experiment is written in assembly and runs in Keil's simulator. If you haven't made a project yet, follow the [Assembly Project](/setup/assembly-project) guide first.
:::

### Example 1: Data Processing Instructions
This example loads two numbers from memory, runs them through arithmetic, bitwise and shift instructions, and stores the result back to memory through a pointer.

::: code-group
<<< @/snippets/assembly/exp2/example1.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: Load the inputs**

```asm
LDR     R1, NUM1
LDR     R2, NUM2
```

There is no `=` here, so each line loads the **value** stored at the label: R1 = 50 and R2 = 12. `NUM1` and `NUM2` are `DCD` words in the `READONLY` area at the end of the file.

**Step 2: Arithmetic**

```asm
ADD     R3, R1, R2
SUB     R3, R3, #4
MUL     R4, R3, R2
```

R3 = 50 + 12 = 62, then 62 - 4 = 58, and R4 = 58 × 12 = 696 (`0x2B8`). `MUL` keeps the low 32 bits of the product, which is all of it here.

**Step 3: Bitwise operations with masks**

```asm
AND     R5, R4, #0xFF
ORR     R5, R5, #0x01
BIC     R5, R5, #0x08
EOR     R5, R5, #0x02
```

`AND` with `0xFF` keeps the low byte, `0xB8`. `ORR` sets bit 0 (`0xB9`), `BIC` clears bit 3 (`0xB1`), and `EOR` flips bit 1 (`0xB3`). Watch R5 in hex as you step: only the masked bits change each time.

**Step 4: Shifts and the barrel shifter**

```asm
LSL     R8, R4, #4
LSR     R9, R4, #8
ADD     R5, R5, R5, LSL #1
```

`LSL #4` multiplies by 16 and `LSR #8` divides by 256, filling with zeros. In the `ADD`, the last operand is shifted before it is added: `R5 + (R5 << 1)` is `R5 * 3`, in one instruction.

**Step 5: Store through a pointer, and read back**

```asm
LDR     R6, RP
STR     R5, [R6]
LDR     R7, [R6]
```

`RP` is a `DCD` that holds the address of `RESULT`, so loading its value gives R6 = &RESULT. `STR R5, [R6]` writes R5 to that address, and the last load reads it back into R7. Open a Memory window at `RESULT` to see the word.
:::

### Example 2: Load/Store with Different Addressing Modes
This example reads a four-word array with each addressing mode and copies what it loads into an `OUT` buffer.

::: code-group
<<< @/snippets/assembly/exp2/example3.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: Immediate offset**

```asm
LDR     R0, =ARRAY
LDR     R1, [R0, #8]
LDR     R7, =OUT
STR     R1, [R7, #0]
```

`LDR R0, =ARRAY` puts the array's address in R0. `[R0, #8]` reads 8 bytes, two words, past it: `ARRAY[2]` = 30. R0 doesn't change. `STR` then copies the value into `OUT[0]`.

**Step 2: Pre-indexed**

```asm
MOV     R2, R0
LDR     R3, [R2, #4]!
STR     R3, [R7, #4]
```

The `!` updates the base first: R2 becomes &`ARRAY[1]`, then the load reads 20 from there. A copy of R0 is used so the base stays where it was for the later steps.

**Step 3: Post-indexed**

```asm
MOV     R4, R0
LDR     R5, [R4], #12
STR     R5, [R7, #8]
```

The offset comes after the brackets, so the load uses R4 as it is (`ARRAY[0]` = 10), and only then R4 moves 12 bytes on, to `ARRAY[3]`.

**Step 4: Register offset**

```asm
MOV     R6, #12
LDR     R8, [R0, R6]
STR     R8, [R7, #12]
MOV     R6, #4
LDR     R9, [R0, R6]
```

The offset is in a register, in bytes: 12 reaches `ARRAY[3]` (40) and 4 reaches `ARRAY[1]` (20). Neither R0 nor R6 changes, so this is the mode for a computed index.
:::

<Checklist id="examples" title="Examples checklist">

- Did you single-step Example 1 and check each arithmetic and bitwise result in hex?
- In Example 2, did you watch how each addressing mode changes the base register, or leaves it alone?
- Did you open a Memory window and see the stored values appear?
- Can you say the difference between pre-indexed and post-indexed addressing?

</Checklist>

## Lab work
### Lab work 1: Bitwise Register Manipulation
Start with `R0 = 0x12345678`. Perform the following operations and observe the results in the debugger (verify in hex and binary):
- Clear bits 4–7 (second hex nibble).
- Set bits 8–11 (force that nibble to `F`).
- Toggle bits 28–31 (highest nibble).

*Hint:* Use `BIC`, `ORR`, and `EOR` with appropriate masks.

### Lab work 2: Temperature Conversion
Convert between Fahrenheit and Celsius using values stored in memory:

$$
C = \frac{5\,(F - 32)}{9} \qquad\qquad F = \frac{9\,C}{5} + 32
$$

Start from the following data definitions:

```asm
        AREA    CONSTANTS, DATA, READONLY
TEMP_F  DCD     70              ; input temperature in Fahrenheit
TEMP_C  DCD     22              ; input temperature in Celsius

        AREA    MYDATA, DATA, READWRITE
OUT_C   SPACE   4               ; TEMP_F converted to Celsius
OUT_F   SPACE   4               ; TEMP_C converted to Fahrenheit
```

- Load both inputs from memory into registers.
- Compute both conversions using `SUB`, `MUL`, `SDIV`, and `ADD`.
- Store the results in `OUT_C` and `OUT_F`, and verify them in the Memory window.
- Change `TEMP_F` to `-40` and run again (the result should also be −40). Explain why the program must use `SDIV` rather than `UDIV`.

*Hint:* Integer division truncates, so multiply **before** you divide. For $F = 70$, computing $(F-32)/9$ first gives $38/9 = 4$ and then $5 \times 4 = 20$, instead of the better answer $190/9 = 21$.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: after clearing bits 4 to 7, setting bits 8 to 11 and toggling bits 28 to 31, does R0 read `0xE2345F08`?
- Did you check the same result in binary?
- Lab work 2: does `OUT_C` read 21 and `OUT_F` read 71 in the Memory window?
- With `TEMP_F` set to -40, does `OUT_C` read -40 too?
- Can you say why the program needs `SDIV` rather than `UDIV`, and why it multiplies before dividing?

</Checklist>
