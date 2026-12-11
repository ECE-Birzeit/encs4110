---
title: "Bit Counter and Parity"
short: "Bit counter and parity"
group: "Assembly"
order: 1
description: "An assembly training assignment: count the 1 bits of each word in a table, store each word's parity as one bit of a result word, and add up the counts. Shifts, masks, flags and a first procedure."
outline: deep
---

# Bit Counter and Parity

Count how many bits are 1 in each word of a table. Many protocols do this to add a **parity bit**: 1 when a word has an odd number of 1s, so that a single flipped bit can be detected at the other end.

::: tip What it trains
**Level:** Assembly (after Experiment 3)

- Testing one bit at a time with a mask or a shift ([Experiment 2](/experiments/exp2-data-processing))
- A loop over a word table, and a loop over 32 bits inside it ([Experiment 3](/experiments/exp3-branching-loops))
- Building a result word bit by bit with `LSL` and `ORR`
- A first procedure: `BL` and `BX LR`
:::

![Top: the word 0x12345678 as 32 bits, bit 31 on the left; its 13 one bits are highlighted, 13 is odd, so its parity bit is 1. Bottom: the results for the seven test words, the count of one bits stored as a byte in COUNTS, and each word's parity as one bit of PARITY: word 0 in bit 0.](/images/training/asm-bits.svg)

## Task

The table `WORDS` holds seven 32-bit words. Write:

1. **`CountOnes`**: takes a word in R0 and returns, in R0, how many of its 32 bits are 1.
2. **The main program**, which for every word `i`:
   - calls `CountOnes` and stores the count as **one byte** in `COUNTS[i]`,
   - sets **bit `i`** of `PARITY` to 1 if the count is odd (bit 0 for the first word),
   - adds the count to `TOTAL`.

**Expected results** (check them in the Memory window):

| Word | Value | `COUNTS[i]` | Parity |
| --- | --- | --- | --- |
| 0 | `0x0000000F` | 4 | 0 |
| 1 | `0x80000001` | 2 | 0 |
| 2 | `0x12345678` | 13 | 1 |
| 3 | `0x00000007` | 3 | 1 |
| 4 | `0xFFFFFFFF` | 32 | 0 |
| 5 | `0x00000000` | 0 | 0 |
| 6 | `0xF0000001` | 5 | 1 |

So `PARITY = 0x0000004C` and `TOTAL = 59`.

**Rules:**

- `CountOnes` works for any word, including `0` and `0xFFFFFFFF`, and changes no register except R0–R3 and R12.
- The main program loops over the table: no copy of the code per word. Changing `WORDS` and `N` must be enough to test other words.

## Starter code

The program shape from the experiments, with a procedure stub and the data. Fill in the procedures; add more if they help.

<<< @/snippets/training/asm-bits.asm{asm} [main.s]

## Stretch goals

- **Faster counting:** `x & (x - 1)` clears the lowest 1 bit of `x`. Count how many times you can do that before `x` is 0: the loop runs once per 1 bit, not 32 times.
- **The busiest word:** store the index of the word with the most 1 bits in `BUSIEST`.
- **Even parity bit:** build a second table where each word gets its parity in bit 31, so every result has an even number of 1s. (Assume bit 31 of the input is 0.)

::: details Hints
- **One bit at a time.** `AND R2, R0, #1` gives bit 0. Then `LSR R0, R0, #1` moves the next bit into place. Repeat 32 times, or stop early when R0 is 0.
- **Or with the carry flag.** `LSRS R0, R0, #1` puts the bit shifted out into C; `ADC R1, R1, #0` adds that carry to the count.
- **Odd or even.** A count is odd when its bit 0 is 1: `AND R3, R0, #1`.
- **Setting bit `i`.** Put 1 in a register, shift it left by `i` (`LSL R3, R3, R4` shifts by the amount in R4), and `ORR` it into the parity word. Keep the parity word in a register and store it once at the end.
- **Calling a procedure from a loop.** `BL CountOnes` overwrites R0–R3 and R12. Keep the loop index, the table address and the running total in R4–R11.
- The [Assembly Cheat Sheet](/notes/assembly) has every instruction and the calling rules.
:::

<Checklist id="training-asm-bits" title="Checklist">

- Do all seven `COUNTS` bytes match the table?
- Is `PARITY` exactly `0x0000004C`, and `TOTAL` 59?
- Does `CountOnes` give 0 for `0x00000000` and 32 for `0xFFFFFFFF`?
- Change one word in `WORDS`: do the results follow without any other change?

</Checklist>
