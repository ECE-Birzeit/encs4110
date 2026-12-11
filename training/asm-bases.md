---
title: "Number Bases"
short: "Number bases"
group: "Assembly"
order: 4
description: "An assembly training assignment: turn a number into text in any base from 2 to 16 by dividing again and again, with the stack putting the digits back in order. Division, remainders, the stack and nested procedures."
outline: deep
---

# Number Bases

Write a number as text in any base from 2 to 16: 255 is `11111111` in binary, `377` in octal, `FF` in hex. Experiment 4's second example does this for base 10; this one works for every base.

::: tip What it trains
**Level:** Assembly (after Experiment 4)

- `UDIV` and `MLS` for a quotient and a remainder ([Experiment 2](/experiments/exp2-data-processing))
- Digits to characters: `'0'`–`'9'` and `'A'`–`'F'`
- The stack to reverse an order: `PUSH` each digit, `POP` them back ([Experiment 4](/experiments/exp4-procedures-stack))
- Nested procedures and a loop over a test table
:::

![Converting 2026 to base 16. Left: divide by 16 again and again; 2026 / 16 = 126 remainder 10, which is the digit A; 126 / 16 = 7 remainder 14, the digit E; 7 / 16 = 0 remainder 7; stop at 0. Each digit is pushed as it is found, last digit first. Right: popping them gives 7, E, A, so the text is "7EA" followed by a 0 byte.](/images/training/asm-bases.svg)

## Task

Write:

1. **`DigitChar`**: takes a digit value 0–15 in R0 and returns its character: `'0'`–`'9'` for 0–9, `'A'`–`'F'` for 10–15.
2. **`ToBase`**: takes a value in R0, a base 2–16 in R1 and a buffer address in R2. It writes the digits, most significant first, followed by a 0 byte, and returns the number of digits in R0. A value of 0 gives `"0"`.
3. **The main program**: for each test `i`, convert `VALUES[i]` in base `BASES[i]` into the buffer at `TEXT + i × 36`, and store the length as one byte in `LENS[i]`.

**Expected results** (in the Memory window, set the display to ASCII to read `TEXT`):

| i | Value | Base | Text | `LENS[i]` |
| --- | --- | --- | --- | --- |
| 0 | 255 | 2 | `11111111` | 8 |
| 1 | 255 | 8 | `377` | 3 |
| 2 | 255 | 10 | `255` | 3 |
| 3 | 255 | 16 | `FF` | 2 |
| 4 | 2026 | 16 | `7EA` | 3 |
| 5 | 0 | 2 | `0` | 1 |
| 6 | `0xFFFFFFFF` | 16 | `FFFFFFFF` | 8 |
| 7 | 100 | 3 | `10201` | 5 |

**Rules:**

- Values are **unsigned**: `0xFFFFFFFF` is 4,294,967,295, not −1.
- `ToBase` keeps R4–R11 as it found them, and SP is back where it started when it returns.

## Starter code

<<< @/snippets/training/asm-bases.asm{asm} [main.s]

## Stretch goals

- **Signed decimal:** a `ToSigned` that writes a `-` first for a negative value, then calls `ToBase` on its absolute value with base 10.
- **Back again:** `FromBase(R0 = text, R1 = base) -> R0 = value`, which reads the digits left to right: value = value × base + digit. Check that it turns every `TEXT` back into its `VALUES` entry.
- **Readable binary:** put a space after every four binary digits, counted from the right: `1111 1111`.

::: details Hints
- **One digit.** `UDIV R3, R0, R1` gives the quotient; `MLS R12, R3, R1, R0` gives the remainder, R0 − R3 × R1. The remainder is the next digit, from the right.
- **Reversing.** The digits come out last first. `PUSH` each one and count them; when the value reaches 0, `POP` the same number of times and store each with `STRB R12, [R2], #1`. Experiment 4's [Example 2](/experiments/exp4-procedures-stack) does exactly this for base 10.
- **A value of 0.** Divide first, test afterwards (a do-while): then 0 still gives one digit, `"0"`.
- **`DigitChar`.** Add 48 (`'0'`) to 0–9. For 10–15, add 55: 10 + 55 = 65, which is `'A'`.
- **Calling `DigitChar` inside the loop** changes R0–R3. Keep the value, base, buffer and count in R4–R7, and start `ToBase` with `PUSH {R4-R7, LR}`.
:::

<Checklist id="training-asm-bases" title="Checklist">

- Do all eight texts match the table, each followed by a 0 byte?
- Are the `LENS` bytes 8, 3, 3, 2, 3, 1, 8, 5?
- Does 0 give `"0"` and not an empty string?
- After `ToBase` returns, is SP the same as before the call?

</Checklist>
