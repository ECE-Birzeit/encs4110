---
title: "Procedures and the Stack"
short: "Procedures and the Stack"
description: "This experiment builds on the branching and loop patterns from Experiment 3 to write modular assembly code."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.4"
part: "Part 1: ARM Assembly"
---

# Procedures and the Stack

This experiment builds on the branching and loop patterns from Experiment 3 to write modular assembly code. You will define procedures, follow the AAPCS calling convention for arguments, return values, and register preservation, and use the stack to save the return address and working registers across nested and recursive calls. By the end of this lab, you will be able to split a program into reusable procedures that call each other safely.

## Objectives

- Call and return from procedures using `BL` and `BX LR`.
- Apply the ARM Procedure Call Standard (AAPCS) to pass parameters, return results, and decide which registers must be preserved.
- Use `PUSH` and `POP` to save and restore callee-saved registers and `LR` on the full descending stack.
- Implement nested and recursive procedures that manage the stack correctly.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with the stack figures, is in [Chapter 4 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.4).

- **Call and return:** `BL Proc` jumps to `Proc` and saves the return address in `LR`. `BX LR` returns.
- **AAPCS, the register rules:**
  - Arguments go in R0 to R3, and the result comes back in R0.
  - R0 to R3, R12 and LR are caller-saved: any call may change them.
  - R4 to R11 are callee-saved: a procedure that uses them saves them first and restores them before it returns.
- **Nested calls:** a `BL` inside a procedure overwrites `LR`. Save it first with `PUSH {LR}` (with any R4 to R11 you use), then end with `POP {..., PC}`: popping into PC returns.
- **The stack is full descending:** it grows towards lower addresses, and SP points at the last word pushed. Each register pushed takes 4 bytes.
- **`PUSH`/`POP` order:** the lowest-numbered register always sits at the lowest address, whatever order you list them in. Every `PUSH` needs a matching `POP`, so SP is back where it started when the procedure returns.
- **Recursion:** a procedure that calls itself is a nested call. Every level pushes its own `LR`, plus any value it still needs after the inner call.
:::

**Lab Notes for this experiment:** [Assembly cheat sheet](/notes/assembly).

## Examples

::: info Setting up the project
This experiment is written in assembly and runs in Keil's simulator. If you haven't made a project yet, follow the [Assembly Project](/setup/assembly-project) guide first.
:::

### Example 1: Nested Uppercase Counter
`CountUpperNested(ptr)` scans a null-terminated string and calls `IsUpper(ch)` for each character. Compare it with [Example 2 of Experiment 3](./exp3-branching-loops#example-2-count-uppercase-letters-in-string), which counts the same letters inline with no procedures.

::: code-group
<<< @/snippets/assembly/exp4/example1.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: `IsUpper`, a leaf procedure**

```asm
IsUpper
        CMP     R0, #'A'
        BLT     not_upper
        CMP     R0, #'Z'
        BGT     not_upper
        MOV     R0, #1
        BX      LR
not_upper
        MOV     R0, #0
        BX      LR
```

The character arrives in R0 and the answer, 1 or 0, leaves in R0. `IsUpper` calls nothing else, so `LR` is never overwritten and `BX LR` can return directly. It uses no R4 to R11, so it saves nothing.

**Step 2: `CountUpperNested` saves what must survive**

```asm
CountUpperNested
        PUSH    {R4, R5, LR}
        MOV     R5, R0
        MOV     R4, #0
```

This procedure calls `IsUpper`, so its `BL` would overwrite `LR`: it is pushed first. The pointer and the count must survive each call too, and R0 to R3 may be changed by the callee, so they live in R4 and R5. Being callee-saved, those two are pushed as well.

**Step 3: The loop calls `IsUpper`**

```asm
cu_next
        LDRB    R0, [R5], #1
        CBZ     R0, cu_done
        BL      IsUpper
        ADD     R4, R4, R0
        B       cu_next
```

Each character is loaded straight into R0, the argument register. `IsUpper` returns 0 or 1 in R0, which is added to the count.

**Step 4: Return the count and restore**

```asm
cu_done
        MOV     R0, R4
        POP     {R4, R5, PC}
```

The count goes in R0, the return register. `POP` restores R4 and R5, and loads the saved `LR` into PC, which is the return.

**Step 5: The caller**

```asm
Reset_Handler
        LDR     R0, =mystring
        BL      CountUpperNested
        LDR     R2, =UPPERCOUNT
        STR     R0, [R2]
```

`Reset_Handler` passes the string address in R0 and stores the result, 5, in `UPPERCOUNT`.
:::

### Example 2: Integer to Decimal String with the Stack
`UIntToStr(value, buf)` writes an unsigned integer as a null-terminated decimal string and returns the number of digits in R0. The stack turns the digits, found last first, into the right order.

::: code-group
<<< @/snippets/assembly/exp4/example2.asm{asm} [main.s]
:::

::: details Code explanation
**Step 1: Save, and set up**

```asm
UIntToStr
        PUSH    {R4, LR}
        MOV     R2, #0
        MOV     R3, #10
```

R4 is callee-saved, so it is pushed before use, together with `LR`. R2 counts the digits and R3 holds the divisor, 10.

**Step 2: Split off one digit and push it**

```asm
its_div
        UDIV    R4, R0, R3
        MLS     R12, R4, R3, R0
        ADD     R12, R12, #'0'
        PUSH    {R12}
        ADD     R2, R2, #1
        MOV     R0, R4
        CMP     R0, #0
        BNE     its_div
```

`UDIV` gives `value / 10`, and `MLS` gives the remainder, `value - (value / 10) * 10`: the last digit. Adding `'0'` turns it into its ASCII character. Digits come out least significant first, and each is pushed, a full 4-byte word for one character. The loop runs until the value reaches 0, and at least once, so 0 still gives `"0"`.

**Step 3: Pop them back in order**

```asm
        MOV     R0, R2
its_pop
        POP     {R12}
        STRB    R12, [R1], #1
        SUBS    R2, R2, #1
        BNE     its_pop
```

The digit count is copied into R0 as the return value. The stack is last in, first out, so the digit pushed last, the most significant one, pops first. Each is written to the buffer, which moves on one byte.

**Step 4: End the string and return**

```asm
MOV     R12, #0
STRB    R12, [R1]
POP     {R4, PC}
```

A `0` byte ends the string. Every digit pushed has been popped, so SP is back where it was after the first `PUSH`, and `POP {R4, PC}` restores R4 and returns.
:::

<Checklist id="examples" title="Examples checklist">

- After Example 1, does `UPPERCOUNT` read 5?
- Did you see `LR` saved before the nested call and restored after it?
- After Example 2, does R0 read 5, and does `NUMSTR` hold `34 30 32 31 33 00` (`"40213"`) in the Memory window?
- Did you watch `SP` drop by 4 with each `PUSH` in the first loop and come back with each `POP` in the second?
- With the value changed to 0, does `NUMSTR` hold `"0"`?

</Checklist>

## Lab work
### Lab work 1: Count Vowels with Procedures
Rewrite [Lab work 1 of Experiment 3](./exp3-branching-loops#lab-work-1-count-vowels-and-non-vowels-in-a-string) as procedures:
- Create a procedure `IsVowel` that takes a character in R0 and returns 1 in R0 if it is a vowel (a, e, i, o, u, upper- or lowercase), and 0 otherwise.
- Create a procedure `CountVowels` that takes a string pointer in R0 and returns the number of vowels in R0, calling `IsVowel` for each character.
- Follow AAPCS conventions for parameter passing and register usage.
- Test it with the Experiment 3 string; the result must match your earlier answer.

### Lab work 2: Factorial Calculation (Recursive)

::: info Note on recursion
Example 1's nested call has one procedure calling a *different* one. In recursion, `FactorialRec` calls *itself*. Each call needs its own copy of `LR` (and of any register it modifies) preserved across the inner call. So every invocation must `PUSH` its own `LR`, and usually the current `n` or partial result, before recursing, then `POP` them back on the way out. Because each active call keeps its own saved values on the stack, the recursion unwinds in reverse order as each `POP`/`BX LR` returns to its caller.
:::

Implement a recursive procedure to calculate the factorial of a non-negative integer:
- Create a procedure `FactorialRec` that takes a non-negative integer in R0 and returns its factorial in R0.
- Use recursion to compute the factorial, with a base case that handles 0! = 1.
- Manage the stack appropriately to save and restore registers as needed.
- Follow AAPCS conventions for parameter passing and register usage.
- Test the procedure with several inputs (including 0 and 1) to verify correctness.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: does `CountVowels` give the same answer as your Experiment 3 program?
- Do `IsVowel` and `CountVowels` take their argument in R0 and return their result in R0, following AAPCS?
- Lab work 2: does `FactorialRec` return 1 for 0 and for 1, and 120 for 5?
- Is `SP` back where it started after the outermost call returns?
- Can you say why every recursive call must save `LR`?

</Checklist>
