---
title: "Branching and Loops"
short: "Branching and Loops"
description: "This experiment introduces program flow control on the ARM Cortex-M4 processor."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.3"
part: "Part 1: ARM Assembly"
---

# Branching and Loops

This experiment introduces program flow control on the ARM Cortex-M4 processor. You will compare values and test bits to set the condition flags, use conditional branches and conditional execution to make decisions, and combine them into `for` and `while` loops that walk through arrays and strings. By the end of this lab, you will be able to translate high-level `if`, `for`, and `while` constructs into assembly. Procedures and the stack build on this in Experiment 4.

## Objectives

- Set the condition flags with compare and test instructions (`CMP`, `CMN`, `TST`, `TEQ`).
- Implement conditional and unconditional branching using ARM branch instructions.
- Choose the correct signed or unsigned condition code for a comparison.
- Use conditional execution (and the `IT` block behind it) to avoid short branches.
- Design and implement loop constructs (`for`, `while`) that process arrays and null-terminated strings.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with the condition code table and how branch offsets are encoded, is in [Chapter 3 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.3).

- **Compare and test** set the flags and store nothing:
  - `CMP Rn, x` works out `Rn - x`; `CMN` works out `Rn + x`.
  - `TST Rn, mask` sets Z when every masked bit is 0; `TEQ` sets Z when the two values are equal.
- **Branches:** `B label` always jumps. `B<cond> label` jumps only if the condition holds. `CBZ`/`CBNZ Rn, label` jump if Rn is zero / not zero, but only forward, only a short way, and only with R0 to R7.
- **Signed or unsigned:** pick the condition that matches your data.
  - Equal: `EQ`, `NE`.
  - Signed: `GT`, `GE`, `LT`, `LE`.
  - Unsigned: `HI`, `HS`, `LO`, `LS`.
  - `-1` is the smallest signed value but the largest unsigned one (`0xFFFFFFFF`).
- **Conditional execution:** most instructions take a condition too (`MOVGT`, `ADDEQ`), which saves a short branch. On the Cortex-M4 these sit inside an `IT` block, and Keil adds the `IT` for you.
- **For loop:** start a counter, then `CMP` it with the length and exit with `BGE`. Run the body, add 1, and `B` back to the compare. Word `i` of an array is `[R0, R1, LSL #2]`.
- **While loop over a string:** `LDRB R2, [R0], #1` reads a character and moves the pointer on. Stop at the `0` byte. `0` and `'0'` (48) are different values.
:::

**Lab Notes for this experiment:** [Assembly cheat sheet](/notes/assembly).

## Examples

::: info Setting up the project
This experiment is written in assembly and runs in Keil's simulator. If you haven't made a project yet, follow the [Assembly Project](/setup/assembly-project) guide first.
:::

### Example 1: Find Maximum Element in Array
This example finds the largest element of a signed array with a for loop and stores it in `MAXRES`.

::: code-group
<<< @/snippets/assembly/exp3/example1.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: Start with the first element**

```asm
LDR     R0, =ARR
MOV     R1, #0
LDR     R2, [R0]
```

R0 points at the array, R1 is the index `i`, and R2, the maximum so far, starts as `ARR[0]`.

**Step 2: The loop test**

```asm
for_start
        CMP     R1, #LEN
        BGE     for_end
```

`CMP` works out `i - LEN` and sets the flags. `BGE` leaves the loop once `i` reaches `LEN`. `LEN` is an `EQU` constant, so it costs no memory.

**Step 3: The body**

```asm
LDR     R3, [R0, R1, LSL #2]
CMP     R3, R2
MOVGT   R2, R3
ADD     R1, R1, #1
B       for_start
```

`LSL #2` turns the index into a byte offset (`i * 4`), so R3 = `ARR[i]`. `MOVGT` copies it into R2 only when it is greater, as a signed number, with no branch. `MOVGT` needs an `IT` block, and Keil inserts one: look for `IT GT` in the Disassembly window. Then `i` goes up by one and the loop repeats.

**Step 4: Store the result**

```asm
for_end
        LDR     R4, =MAXRES
        STR     R2, [R4]
```

The maximum goes to `MAXRES` in RAM, where a Memory window shows it. For this array it is 30. Because the test is signed, -5 is never taken for a large value.
:::

### Example 2: Count Uppercase Letters in String
This example walks a null-terminated string with a while loop and counts the letters from `A` to `Z`.

::: code-group
<<< @/snippets/assembly/exp3/example2.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: Read one character and stop at the end**

```asm
        LDR     R0, =MYSTR
        MOV     R1, #0
while_next
        LDRB    R2, [R0], #1
        CBZ     R2, while_end
```

`LDRB` with post-indexing reads one byte and moves the pointer on to the next. `CBZ` leaves the loop at the `0` byte that ends the string. R1 is the count.

**Step 2: Is it between `A` and `Z`?**

```asm
CMP     R2, #'A'
BLT     while_next
CMP     R2, #'Z'
BGT     while_next
```

`#'A'` is the character's ASCII code, 65. A character below `A` or above `Z` skips straight back to read the next one.

**Step 3: Count it, then go round again**

```asm
        ADD     R1, R1, #1
        B       while_next
while_end
        LDR     R3, =UPPERCOUNT
        STR     R1, [R3]
```

Only uppercase letters reach the `ADD`. After the loop the count is stored in `UPPERCOUNT`: 5 for `"Hello ARM World!"`.
:::

<Checklist id="examples" title="Examples checklist">

- After Example 1, does `MAXRES` hold 30, the largest element of the array?
- Did you find the `IT` instruction the assembler added before `MOVGT`, in the Disassembly window?
- After Example 2, does `UPPERCOUNT` hold 5, the number of uppercase letters?
- Can you say how Example 1's for loop and Example 2's while loop decide when to stop?

</Checklist>

## Lab work
### Lab work 1: Count Vowels and Non-Vowels in a String
Write a program that scans the following null-terminated string, stored with `DCB`:

```asm
MYSTR   DCB  "ARM assembly language is important to learn!", 0
```

- Use R0 as the pointer to the current character.
- Count vowels (a, e, i, o, u, **upper- or lowercase**) in R1.
- Count every other character (consonants, spaces, and punctuation, but not the terminating `0`) in R2.
- Run the program and record the final values of R1 and R2. As a self-check, R1 + R2 must equal the string length.

*Hint:* Converting a letter to lowercase first (`ORR R3, R3, #0x20`) halves the number of comparisons. Think about why this is safe for letters, and why it doesn't turn a space or `!` into a vowel.

### Lab work 2: Signed Array Statistics
Given the array of signed words:

```asm
ARR     DCD  7, -3, 12, -8, 0, 5, -1
LEN     EQU  7
```

Using a single loop over the array, compute:
- the sum of all elements in R1,
- the minimum element in R2,
- the number of negative elements in R3.

Then change the condition you used to update the minimum from the signed form (`LT`/`GE`) to the unsigned form (`LO`/`HS`) and run the program again. Report the new value of R2 and explain why it changed.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: did you record R1 (vowels) and R2 (everything else), and does R1 + R2 equal 44, the string's length?
- Did you count uppercase and lowercase vowels alike?
- Lab work 2: does R1 (the sum) read 12, R2 (the minimum) -8, and R3 (the negatives) 3?
- After switching the minimum test to `LO`/`HS`, did R2 change, and can you say why?
- Can you say why `ORR R3, R3, #0x20` safely lowercases a letter?

</Checklist>
