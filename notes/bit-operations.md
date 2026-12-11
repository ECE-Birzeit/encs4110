---
title: "Bit Operations Cheat Sheet"
short: "Bit operations"
group: "C Reference"
order: 2
description: "Set, clear, toggle and test register bits in C, change multi-bit fields, and avoid the classic mistakes: precedence, write-only registers, and bit 31."
outline: deep
---

# Bit Operations Cheat Sheet

Printable version: [PDF](/notes/encs4110_bit-operations.pdf).

Every peripheral is set up by changing particular bits of particular registers, and leaving the others alone. These are the patterns, with `GPIOF->DATA` and PF1 (bit 1) as the example.

## One bit

| Do this | Write | What it does |
| --- | --- | --- |
| Set bit 1 | `GPIOF->DATA \|= (1 << 1);` | OR with a 1 in bit 1: bit 1 becomes 1, the others are kept. |
| Clear bit 1 | `GPIOF->DATA &= ~(1 << 1);` | `~` makes every bit 1 except bit 1; AND keeps the others and clears bit 1. |
| Toggle bit 1 | `GPIOF->DATA ^= (1 << 1);` | XOR with 1 flips the bit; XOR with 0 keeps it. |
| Test bit 4 | `if (GPIOF->DATA & (1 << 4))` | Nonzero if bit 4 is 1, zero if it's 0. |
| Test for 0 | `if ((GPIOF->DATA & (1 << 4)) == 0)` | Mind the brackets: see below. |

`(1 << n)` is a number with only bit n set: `(1 << 4)` is `0x10`, binary `0001 0000`.

## Several bits at once

```c
GPIOF->DIR |= (1 << 1) | (1 << 2) | (1 << 3);   // Set bits 1, 2, 3: the same as |= 0x0E
GPIOF->DIR &= ~((1 << 4) | (1 << 0));           // Clear bits 4 and 0
```

OR the bits together first, then use them like one bit. Note the extra brackets inside `~(...)`.

## A field: several bits that hold one value

Some registers pack a small number per pin, like `PCTL`, with 4 bits per pin. To put 7 in PF2's field (bits 11:8):

```c
GPIOF->PCTL = (GPIOF->PCTL & ~(0xF << 8))       // 1. clear the field
            | (0x7 << 8);                       // 2. put the new value in it
```

Clear first, then OR: OR alone can only add 1s, so an old value in the field would mix with the new one. `0xF << 8` is a mask of the field's 4 bits.

## Read-modify-write, or just write?

| Register kind | Examples | How to write |
| --- | --- | --- |
| Shared settings, one bit per pin or feature | `DIR`, `DEN`, `AFSEL`, `PUR`, `IM`, `RCGCGPIO` | `\|=` and `&= ~`: change your bits, keep everyone else's. |
| Write-1-to-clear | `ICR`, `ISC` | Plain `=`: a 1 clears that flag, a 0 does nothing. |
| Write-to-act | `PSSI`, `NVIC->ISER` | Plain `=`: writing 0 bits has no effect. |
| A whole value | `TAILR`, `LOAD`, `IBRD`, `MTPR` | Plain `=`. |

A plain `=` on a shared register wipes every other bit: `GPIOF->DEN = (1 << 1);` turns off the digital function of every other Port F pin. On Port C it takes the debugger's pins away.

## Classic mistakes

::: details Missing brackets in a test
```c
if (GPIOF->DATA & (1 << 4) == 0)      // Wrong
if ((GPIOF->DATA & (1 << 4)) == 0)    // Right
```
`==` binds tighter than `&`, so the first line is `DATA & ((1 << 4) == 0)`, which is `DATA & 0`: always false.
:::

::: details `&` versus `&&`, `|` versus `||`
`&` and `|` work on every bit; `&&` and `||` treat the whole value as true or false. `GPIOF->DATA && (1 << 4)` is true whenever any pin is high.
:::

::: details Bit 31 and the `U` suffix
`1 << 4` is a signed `int`, which is fine for bits 0 to 30. `1 << 31` shifts into the sign bit, which C doesn't define; write `1U << 31` or `0x80000000`. Every example on this site stays below bit 31, so it uses plain `1 << n`.
:::

::: details Toggling a colour with `^=`
`^=` flips whatever is there. If red is on and you toggle green, you get yellow, not green. To show exactly one colour, clear the LED bits and set the one you want: `GPIOF->DATA = (GPIOF->DATA & ~0x0E) | (1 << 3);`.
:::

## Hex and binary

| Hex | Binary | | Hex | Binary |
| --- | --- | --- | --- | --- |
| `0x1` | `0001` | | `0x9` | `1001` |
| `0x2` | `0010` | | `0xA` | `1010` |
| `0x3` | `0011` | | `0xB` | `1011` |
| `0x4` | `0100` | | `0xC` | `1100` |
| `0x5` | `0101` | | `0xD` | `1101` |
| `0x6` | `0110` | | `0xE` | `1110` |
| `0x7` | `0111` | | `0xF` | `1111` |
| `0x8` | `1000` | | `0x10` | `0001 0000` |

Each hex digit is 4 bits, so `0x0E` is `0000 1110`: bits 1, 2 and 3, the three LEDs.
