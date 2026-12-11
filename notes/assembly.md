---
title: "Assembly Cheat Sheet"
short: "Assembly cheat sheet"
group: "Assembly"
order: 1
description: "The ARM Cortex-M4 assembly of Experiments 1–4 on one page: registers and flags, directives, the instructions by kind, condition codes, addressing modes, C patterns written in assembly, and calling functions."
outline: deep
---

# Assembly Cheat Sheet

Printable version: [PDF](/notes/encs4110_assembly.pdf), without the quiz.

Everything Experiments 1–4 use, in one place. Each instruction is shown with what it does in C-like terms. For the full story, see [Chapter 1 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.1) and the [Cortex-M4 Generic User Guide](https://developer.arm.com/documentation/dui0553/latest/).

## Registers and flags

| Register | Name | Holds |
| --- | --- | --- |
| R0–R12 | General purpose | Your values |
| R13 | SP, stack pointer | Address of the top of the stack |
| R14 | LR, link register | Where to go back to after a `BL` |
| R15 | PC, program counter | Address of the next instruction |
| xPSR | Program status | The flags N, Z, C, V |

The flags change **only** when an instruction has the `S` suffix (`ADDS`, `SUBS`, `MOVS`), or is a compare (`CMP`, `CMN`, `TST`, `TEQ`):

| Flag | Set to 1 when |
| --- | --- |
| **N**, negative | Bit 31 of the result is 1 |
| **Z**, zero | The result is 0 |
| **C**, carry | An add carried out of bit 31, or a subtract did **not** borrow (unsigned `a` ≥ `b`) |
| **V**, overflow | A signed result doesn't fit: two positives gave a negative, or two negatives a positive |

## Program shape

```asm
        AREA    RESET, CODE, READONLY
        EXPORT  __Vectors
__Vectors
        DCD     0x20001000          ; Initial SP
        DCD     Reset_Handler       ; Reset vector
        ALIGN

        AREA    MYCODE, CODE, READONLY
        ENTRY
        EXPORT  Reset_Handler
Reset_Handler
        ; Your program
STOP    B       STOP                ; Stay here when done

        AREA    CONSTANTS, DATA, READONLY
TABLE   DCD     10, 20, 30          ; Constants live in flash

        AREA    MYDATA, DATA, READWRITE
RESULT  SPACE   4                   ; RAM: reserved, not initialised

        END
```

- **Labels start in column 1.** Instructions and directives are indented. A label written with a space before it is read as an instruction, and the assembler complains.
- Comments start with `;`.

### Directives

Directives tell the assembler what to do; they aren't instructions the processor runs.

| Directive | Does | Example |
| --- | --- | --- |
| `AREA` | Starts a section of code or data | `AREA MYCODE, CODE, READONLY` |
| `ENTRY` | Marks where the program starts | |
| `EXPORT` | Makes a label visible to other files | `EXPORT Reset_Handler` |
| `DCD` | 32-bit words | `ARR DCD 10, -5, 0x20` |
| `DCW` | 16-bit halfwords | `DCW 1000` |
| `DCB` | Bytes, or a string | `MSG DCB "Hello", 0` |
| `SPACE` | Reserves bytes, in RAM | `BUF SPACE 12` |
| `EQU` | Names a constant, no memory used | `LEN EQU 6` |
| `ALIGN` | Pads to a 4-byte boundary | After `DCB` data |
| `END` | End of the file | |

A string needs its `0` at the end by hand: `DCB "Hello", 0`.

## Loading values

| Instruction | Does | Use for |
| --- | --- | --- |
| `MOV R0, #5` | R0 = 5 | Small constants, and 16-bit ones |
| `MOV R0, R1` | R0 = R1 | Copying a register |
| `MOVT R0, #0x1234` | Upper 16 bits of R0 = `0x1234`, lower 16 kept | Building a 32-bit value |
| `MOV32 R0, #0x12345678` | R0 = any 32-bit value (becomes `MOVW` + `MOVT`) | Big constants |
| `LDR R0, =0x12345678` | R0 = any 32-bit value, from a table in flash | Big constants |
| `LDR R0, =ARR` | R0 = the **address** of `ARR` | Pointing at data |
| `MVN R0, #0` | R0 = NOT 0 = `0xFFFFFFFF` | Inverted constants |

`LDR R0, =ARR` gives the **address**; to read what's there, follow it with `LDR R1, [R0]`.

## Arithmetic

| Instruction | C equivalent | Notes |
| --- | --- | --- |
| `ADD R0, R1, R2` | `R0 = R1 + R2` | `ADDS` sets the flags |
| `ADD R0, R0, #1` | `R0++` | |
| `SUB R0, R1, R2` | `R0 = R1 - R2` | |
| `RSB R0, R1, #0` | `R0 = 0 - R1` | Reverse subtract: negates |
| `MUL R0, R1, R2` | `R0 = R1 * R2` | Lower 32 bits of the product |
| `MLA R0, R1, R2, R3` | `R0 = R1 * R2 + R3` | Multiply-accumulate |
| `MLS R0, R1, R2, R3` | `R0 = R3 - R1 * R2` | With `UDIV`: a remainder |
| `UDIV R0, R1, R2` | `R0 = R1 / R2` | Unsigned, rounds down |
| `SDIV R0, R1, R2` | `R0 = R1 / R2` | Signed, rounds toward 0 |

There's no remainder instruction. `value % 10` takes two:

```asm
        UDIV    R2, R0, R1          ; R2 = value / 10   (R1 = 10)
        MLS     R3, R2, R1, R0      ; R3 = value - (value / 10) * 10 = value % 10
```

## Logic and shifts

| Instruction | C equivalent | Use for |
| --- | --- | --- |
| `AND R0, R1, R2` | `R0 = R1 & R2` | Keeping some bits |
| `ORR R0, R0, #0x10` | `R0 \|= 0x10` | Setting bits |
| `BIC R0, R0, #0x10` | `R0 &= ~0x10` | Clearing bits |
| `EOR R0, R0, #0x10` | `R0 ^= 0x10` | Toggling bits |
| `MVN R0, R1` | `R0 = ~R1` | Inverting every bit |
| `LSL R0, R1, #2` | `R0 = R1 << 2` | Multiply by 4 |
| `LSR R0, R1, #2` | `R0 = R1 >> 2` (unsigned) | Divide by 4, unsigned |
| `ASR R0, R1, #2` | `R0 = R1 >> 2` (signed) | Divide by 4, keeps the sign |
| `ROR R0, R1, #8` | Rotate right by 8 | Bits from the right end come back on the left |

A shift can ride along on the last operand of most instructions: `ADD R0, R1, R2, LSL #2` is `R0 = R1 + R2 * 4`.

## Compare and branch

| Instruction | Does |
| --- | --- |
| `CMP R0, R1` | Computes `R0 - R1` for the flags only |
| `CMP R0, #10` | Same, with a constant |
| `CMN R0, #1` | Computes `R0 + 1` for the flags: compare with −1 |
| `TST R0, #0x10` | Computes `R0 & 0x10` for the flags: Z = 1 when bit 4 is 0 |
| `B label` | Always jump |
| `Bcc label` | Jump if condition `cc` holds (below) |
| `CBZ R0, label` | Jump if R0 is 0, flags not needed (forward jumps only) |
| `CBNZ R0, label` | Jump if R0 is not 0 |
| `BL func` | Call a function: LR = return address |
| `BX LR` | Return from a function |

### Condition codes

After `CMP a, b`, pick the condition by whether the numbers are **signed** or **unsigned**:

| Meaning | Signed | Unsigned |
| --- | --- | --- |
| a == b | `EQ` | `EQ` |
| a != b | `NE` | `NE` |
| a > b | `GT` | `HI` |
| a >= b | `GE` | `HS` (also `CS`) |
| a < b | `LT` | `LO` (also `CC`) |
| a <= b | `LE` | `LS` |

And on single flags: `MI` (negative, N = 1), `PL` (positive or zero, N = 0), `VS` (overflow, V = 1), `VC` (no overflow).

The same codes work on most instructions, not only branches: `MOVGT R2, R3` copies only when the last compare said "greater". Experiment 3's maximum search uses it.

## Load and store

| Instruction | Moves | C equivalent |
| --- | --- | --- |
| `LDR R0, [R1]` | 32-bit word from memory | `R0 = *(uint32_t *)R1` |
| `LDRB R0, [R1]` | Byte, upper 24 bits = 0 | `R0 = *(uint8_t *)R1` |
| `LDRSB R0, [R1]` | Byte, sign-extended | `R0 = *(int8_t *)R1` |
| `LDRH R0, [R1]` | Halfword, upper 16 bits = 0 | `R0 = *(uint16_t *)R1` |
| `LDRSH R0, [R1]` | Halfword, sign-extended | `R0 = *(int16_t *)R1` |
| `STR R0, [R1]` | 32-bit word to memory | `*(uint32_t *)R1 = R0` |
| `STRB R0, [R1]` | Lowest byte of R0 | `*(uint8_t *)R1 = R0` |
| `STRH R0, [R1]` | Lowest halfword of R0 | `*(uint16_t *)R1 = R0` |

### Addressing modes

| Form | Address used | R1 afterwards | Use for |
| --- | --- | --- | --- |
| `[R1]` | R1 | Unchanged | One value |
| `[R1, #4]` | R1 + 4 | Unchanged | A struct field, the next word |
| `[R1, R2]` | R1 + R2 | Unchanged | Byte array: `arr[i]` |
| `[R1, R2, LSL #2]` | R1 + R2 × 4 | Unchanged | Word array: `arr[i]` |
| `[R1, #4]!` | R1 + 4 | R1 + 4 | Pre-index: move, then access |
| `[R1], #4` | R1 | R1 + 4 | Post-index: access, then move (`*p++`) |

Word arrays need the index times 4 (`LSL #2`); byte strings use the index as is.

## C patterns in assembly

### if / else

```asm
        ; if (R0 > 10) R1 = 1; else R1 = 0;     (signed)
        CMP     R0, #10
        BLE     else_part           ; Jump on the OPPOSITE condition
        MOV     R1, #1
        B       end_if
else_part
        MOV     R1, #0
end_if
```

### for loop over an array

```asm
        ; sum = 0; for (i = 0; i < LEN; i++) sum += ARR[i];
        LDR     R0, =ARR            ; R0 = &ARR[0]
        MOV     R1, #0              ; i
        MOV     R2, #0              ; sum
loop
        CMP     R1, #LEN
        BGE     done                ; i >= LEN: finished
        LDR     R3, [R0, R1, LSL #2]; R3 = ARR[i]
        ADD     R2, R2, R3
        ADD     R1, R1, #1          ; i++
        B       loop
done
```

### while over a string

```asm
        ; count = 0; while (*s != 0) { count++; s++; }
        LDR     R0, =MSG
        MOV     R1, #0
next
        LDRB    R2, [R0], #1        ; R2 = *s, then s++
        CBZ     R2, finished        ; '\0': stop
        ADD     R1, R1, #1
        B       next
finished
```

### Counting down

A loop that counts to 0 needs no `CMP`: `SUBS` sets Z when the counter reaches 0.

```asm
        MOV     R1, #5
again
        ; ... body ...
        SUBS    R1, R1, #1          ; R1--, Z = 1 when it hits 0
        BNE     again
```

## Functions

`BL func` jumps to `func` and puts the return address in LR. `BX LR` jumps back.

### Calling convention

Every function follows the same rules (the **AAPCS**), so any function can call any other, including C functions:

| Registers | Role | Who keeps them safe |
| --- | --- | --- |
| R0–R3 | First four **arguments**; R0 is the **return value** | Nobody: a call may change them |
| R4–R11 | Your long-lived values | The function that uses them: `PUSH` at the start, `POP` at the end |
| R12 | Scratch | Nobody |
| LR | Return address | A function that calls another function: `PUSH` it |

### A leaf function: calls nothing

```asm
; Square: R0 = R0 * R0
Square
        MUL     R0, R0, R0
        BX      LR
```

### A function that calls another

`BL` overwrites LR, so save it first with `PUSH`; `POP {..., PC}` at the end restores everything and returns in one instruction. And R0–R3 are **not** kept across a call: copy what you still need into R4–R11 before the `BL`.

```asm
; SumSquares(R0 = a, R1 = b) -> R0 = a*a + b*b
SumSquares
        PUSH    {R4, R5, LR}
        MOV     R5, R1              ; Keep b safe in R5
        BL      Square              ; R0 = a*a
        MOV     R4, R0              ; Keep a*a in R4
        MOV     R0, R5
        BL      Square              ; R0 = b*b
        ADD     R0, R0, R4          ; Return a*a + b*b
        POP     {R4, R5, PC}        ; Restore and return
```

### The stack

- `PUSH {R4, LR}` lowers SP by 8 and stores both; `POP {R4, PC}` loads them back and raises SP.
- Every `PUSH` needs a matching `POP` with the **same registers**, on every path out of the function.
- Write the list in register-number order. The stack always stores them by number, whatever order you write.
- Recursion (Experiment 4's factorial) is a function that `BL`s itself: each call pushes its own LR and values, so the stack holds one frame per call.

## Common mistakes

::: details Flags didn't change
`ADD` and `SUB` don't set flags; `ADDS` and `SUBS` do. A `BEQ` after a plain `SUB` tests whatever the last `S` instruction left behind.
:::

::: details Signed and unsigned branches mixed up
`-1` is `0xFFFFFFFF`: as unsigned it's the biggest number. After `CMP R0, R1`, `BGT` treats both as signed and `BHI` as unsigned. Pick by what the data means.
:::

::: details `LDR` on a string
A string is bytes: read it with `LDRB` and step by 1. `LDR` reads 4 characters at once into one register.
:::

::: details Word array without `LSL #2`
`LDR R3, [R0, R1]` with `R1 = i` reads from byte offset i, the middle of a word. Use `[R0, R1, LSL #2]`, or step the pointer by 4.
:::

::: details A function that never returns, or returns to the wrong place
A nested `BL` overwrote LR because it wasn't pushed, or a `PUSH` and `POP` list don't match. Check that every function that calls another starts with `PUSH {..., LR}` and ends with `POP {..., PC}`.
:::

::: details Reading RAM before writing it
`SPACE` reserves RAM but doesn't fill it. In these projects it holds whatever was there at power-up, so write a `READWRITE` variable before you read it.
:::

## Check yourself

<PrelabQuiz id="note-assembly" title="Five questions on assembly">

1. `SUB R0, R0, #5` leaves R0 = 0. Does a `BEQ` right after it always branch?
   - [ ] Yes, the result is 0
   - [x] No: `SUB` doesn't change the flags, so `BEQ` tests whatever set them last
   - [ ] No: `BEQ` needs a `CMP` with two registers
   - [ ] Yes, but only in the simulator
   > Only `SUBS` (with the S) sets Z. Use `SUBS`, or `CMP R0, #0`.

2. R1 and R2 hold signed numbers. After `CMP R1, R2`, which branch jumps when R1 > R2?
   - [x] `BGT`
   - [ ] `BHI`
   - [ ] `BCS`
   - [ ] `BPL`
   > `GT` compares as signed; `HI` treats the numbers as unsigned, so −1 would look bigger than everything.

3. R0 holds the address of a word array and R1 an index `i`. Which instruction loads element `i`?
   - [ ] `LDR R2, [R0, R1]`
   - [x] `LDR R2, [R0, R1, LSL #2]`
   - [ ] `LDRB R2, [R0, R1]`
   - [ ] `LDR R2, [R1, R0, LSL #2]`
   > Each word is 4 bytes, so the byte offset is `i × 4`: `LSL #2`.

4. A function calls another with `BL`. What must it do first?
   - [ ] Nothing: `BL` saves everything
   - [ ] Clear R0–R3
   - [x] Save LR (and any of R4–R11 it uses) with `PUSH`
   - [ ] Move SP to a new address
   > The inner `BL` overwrites LR. `PUSH {R4, LR}` at the start and `POP {R4, PC}` at the end restore it and return.

5. Which registers may a function you call change without putting them back?
   - [x] R0–R3 and R12
   - [ ] R4–R11
   - [ ] None of them
   - [ ] All of them except SP
   > That's the calling convention: R0–R3 and R12 are scratch, so keep anything you need across a call in R4–R11.

</PrelabQuiz>
