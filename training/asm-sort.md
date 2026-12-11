---
title: "Sorting an Array"
short: "Sorting an array"
group: "Assembly"
order: 2
description: "An assembly training assignment: copy a signed array from flash into RAM, sort it with bubble sort, and read off the smallest and largest values. Nested loops, indexed loads and stores, and signed comparisons."
outline: deep
---

# Sorting an Array

Sort a table of signed numbers, smallest first. The table is in flash, which the program can't change, so it first copies it into RAM and sorts the copy.

::: tip What it trains
**Level:** Assembly (after Experiment 3)

- Indexed loads and stores on a word array: `[R0, R1, LSL #2]` ([Experiment 2](/experiments/exp2-data-processing))
- Two nested loops ([Experiment 3](/experiments/exp3-branching-loops))
- **Signed** comparisons: `BGT` and `BLE`, not `BHI` and `BLS`
- Procedures that take an address and a count as arguments
:::

![Bubble sort on 5, -2, 9, 0, 3, smallest first. Each pass compares neighbours left to right and swaps a pair that is in the wrong order (marked), so the biggest remaining value moves to the end, where it stays (shaded). Pass 1 gives -2 5 0 3 9, pass 2 gives -2 0 3 5 9, passes 3 and 4 swap nothing.](/images/training/asm-sort.svg)

## Task

Write:

1. **`Copy`**: copies R2 words from the address in R0 to the address in R1.
2. **`Sort`**: sorts R1 signed words at the address in R0, in place, smallest first, with **bubble sort**: compare each pair of neighbours, and swap them if the left one is bigger. One pass puts the biggest value at the end; `N − 1` passes sort the whole array.
3. **The main program**: copy `ARR` into `SORTED`, sort `SORTED`, then store its smallest value in `MIN` and its largest in `MAX`.

**Expected results:**

| | Value |
| --- | --- |
| `ARR` (unchanged) | 23, −5, 0, 108, −42, 7, 7, −1, 64, 15 |
| `SORTED` | −42, −5, −1, 0, 7, 7, 15, 23, 64, 108 |
| `MIN` | −42 (`0xFFFFFFD6`) |
| `MAX` | 108 (`0x0000006C`) |

**Rules:**

- `Copy` and `Sort` work for any address and any count, including 1.
- Equal values (the two 7s) stay next to each other; nothing is lost or duplicated.

## Starter code

<<< @/snippets/training/asm-sort.asm{asm} [main.s]

## Stretch goals

- **Stop early:** keep a flag that records whether a pass swapped anything. A pass with no swaps means the array is sorted: stop. How many passes does the test array need?
- **Largest first:** sort the other way round. How few characters of the program do you have to change?
- **Unsigned:** swap `BGT` for `BHI`. Where does −1 end up, and why?
- **Median:** with 10 values, the median is the average of the 5th and 6th sorted values. Store it in `MEDIAN`.

::: details Hints
- **Two loops.** The outer one counts passes, `N − 1` of them. The inner one walks `j` from 0 to `N − 2 − pass` and compares element `j` with element `j + 1`.
- **Neighbours.** With R0 pointing at element `j`, `LDR R2, [R0]` and `LDR R3, [R0, #4]` load the pair; swapping is `STR R3, [R0]` and `STR R2, [R0, #4]`.
- **Signed.** `CMP R2, R3` then `BLE no_swap` skips the swap when the left one is not bigger. `BLS` would compare them as unsigned, and −1 would look like the biggest number.
- **`MIN` and `MAX`.** After sorting they are simply the first and last elements: no extra loop needed.
- The [Assembly Cheat Sheet](/notes/assembly) has the addressing modes and the condition codes.
:::

<Checklist id="training-asm-sort" title="Checklist">

- Is `SORTED` exactly −42, −5, −1, 0, 7, 7, 15, 23, 64, 108?
- Is `ARR` in flash unchanged?
- Are `MIN` and `MAX` −42 and 108?
- With `N` changed to 1 or 2, does the program still finish and give the right result?

</Checklist>
