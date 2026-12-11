---
title: "Palindrome Checker"
short: "Palindrome checker"
group: "Assembly"
order: 3
description: "An assembly training assignment: decide whether each string in a table reads the same both ways, ignoring spaces and capitals. Byte loads, two pointers, a table of addresses, and procedures that call procedures."
outline: deep
---

# Palindrome Checker

A palindrome reads the same backwards: *Level*, *Never odd or even*. Check a table of strings, ignoring spaces and the difference between capitals and small letters.

::: tip What it trains
**Level:** Assembly (after Experiment 4)

- Strings as bytes: `LDRB`, and the 0 at the end ([Experiment 3](/experiments/exp3-branching-loops))
- Two pointers moving towards each other
- A table of addresses: `LDR R0, [R1, R2, LSL #2]`
- Procedures that call other procedures: `PUSH {..., LR}` and `POP {..., PC}` ([Experiment 4](/experiments/exp4-procedures-stack))
:::

![The string "Never odd or even" as bytes with their indexes. A left pointer starts at the first character and a right pointer at the last; each step skips spaces, turns both letters into capitals, and compares them: N with N, E with E, V with V, and so on. They meet in the middle with every pair equal, so it is a palindrome.](/images/training/asm-palindrome.svg)

## Task

Write:

1. **`ToUpper`**: takes a character in R0 and returns it as a capital if it's a small letter (`'a'`–`'z'`); anything else comes back unchanged.
2. **`StrLen`**: takes a string's address in R0 and returns the number of characters before its 0 byte.
3. **`IsPalindrome`**: takes a string's address in R0 and returns 1 if it's a palindrome, 0 if not. Spaces are skipped, and capitals and small letters count as the same. It uses `StrLen` to find the last character and `ToUpper` before comparing.
4. **The main program**: for every string in the table `STRS`, store `IsPalindrome`'s answer as one byte in `RESULTS[i]`, and the number of palindromes in `COUNT`.

**Expected results:**

| i | String | `RESULTS[i]` |
| --- | --- | --- |
| 0 | `Level` | 1 |
| 1 | `Never odd or even` | 1 |
| 2 | `ARM Cortex` | 0 |
| 3 | `A` | 1 |
| 4 | `Was it a car or a cat I saw` | 1 |
| 5 | (empty) | 1 |

So `COUNT = 5`.

**Rules:**

- The strings stay as they are: compare copies of the characters in registers, don't change them in memory.
- An empty string and a one-letter string are palindromes.

## Starter code

<<< @/snippets/training/asm-palindrome.asm{asm} [main.s]

## Stretch goals

- **Punctuation too:** skip everything that isn't a letter, so `"Step on no pets!"` and `"A man, a plan, a canal: Panama"` pass.
- **Where it breaks:** for a string that isn't a palindrome, store the index of the first character that didn't match.
- **Reverse it:** write `Reverse(R0 = source, R1 = destination)`, which writes the string backwards, with its 0 byte, using the stack.

::: details Hints
- **Two pointers.** Left = the string's address; right = address + length − 1. While left < right: skip a space on either side (move that pointer and try again), load both letters, `ToUpper` both, compare, then move left up and right down.
- **Comparing the pointers.** They are addresses, so compare them unsigned: `CMP R4, R5` then `BHS done` (left ≥ right: finished, all matched).
- **`ToUpper`.** A small letter is from 97 (`'a'`) to 122 (`'z'`). Subtract 32 to get its capital. Two compares decide if it's in that range.
- **Saving registers.** `IsPalindrome` calls `ToUpper` in the middle of its loop, which may change R0–R3. Keep the two pointers in R4 and R5, and start with `PUSH {R4-R7, LR}`.
- **The table of addresses.** `STRS` holds addresses, one word each: `LDR R0, [R6, R4, LSL #2]` with R6 = `STRS` and R4 = `i` loads the address of string `i`.
:::

<Checklist id="training-asm-palindrome" title="Checklist">

- Are the six `RESULTS` bytes 1, 1, 0, 1, 1, 1, and `COUNT` 5?
- Are the strings in memory unchanged after the run?
- Does `ToUpper` leave `' '`, `'A'` and `'5'` alone?
- Does every procedure that calls another start with `PUSH {..., LR}` and end with `POP {..., PC}`?

</Checklist>
