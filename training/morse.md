---
title: "Morse Code Keyer"
short: "Morse code"
order: 4
description: "A training assignment: tap Morse code on a button, decode it on the board, and send the letters to a PC over UART; the PC can send text back to be blinked. Press timing, lookup tables and UART."
outline: deep
---

# Morse Code Keyer

Turn SW1 into a telegraph key. Short taps are dots, long ones are dashes; the board decodes them into letters and types them on your PC. And the other way: text typed on the PC is blinked back in Morse on the LED.

::: tip What it trains
**Level:** 3 of 4

- Measuring how long a button is held and how long it's been released ([Long presses](/notes/long-press))
- UART in both directions ([Experiment 10](/experiments/exp10-uart))
- Lookup tables and strings
:::

## What it does

**Board to PC:**

1. While SW1 is held, the green LED is on.
2. A press shorter than 200 ms is a **dot**, a longer one a **dash**.
3. When SW1 has been released for more than 600 ms, the dots and dashes so far are one **letter**: the board looks it up and sends it to PuTTY.
4. Released for more than 1.4 s after a letter: a **space** is sent.

**PC to board:**

5. A line typed in PuTTY (letters and spaces) is blinked on the blue LED: a dot is 200 ms on, a dash 600 ms on, 200 ms off between them, 600 ms between letters, 1.4 s between words.

| Letter | Code | | Letter | Code | | Letter | Code |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | `.-` | | J | `.---` | | S | `...` |
| B | `-...` | | K | `-.-` | | T | `-` |
| C | `-.-.` | | L | `.-..` | | U | `..-` |
| D | `-..` | | M | `--` | | V | `...-` |
| E | `.` | | N | `-.` | | W | `.--` |
| F | `..-.` | | O | `---` | | X | `-..-` |
| G | `--.` | | P | `.--.` | | Y | `-.--` |
| H | `....` | | Q | `--.-` | | Z | `--..` |
| I | `..` | | R | `.-.` | | | |

## Stretch goals

- **Digits:** add 0 to 9 (five symbols each: `-----` is 0, `.----` is 1, ...).
- **Adjustable speed:** SW2 makes everything 20% faster or slower; the dot/dash threshold follows.
- **Learn mode:** the board blinks a random letter, you tap it back, and it tells you over UART if you got it right.
- **No PC:** show the decoded text on the [I2C LCD](/extras/i2c-lcd) instead.

::: details Hints
- Debounce SW1 as in [Debouncing with SysTick](/notes/debouncing) and time the hold as in [Long presses](/notes/long-press), but decide dot or dash at the **release**: you only know the length once it ends.
- Build each letter as a string, `char code[6]`, adding `'.'` or `'-'` per press, then search a table: `const char *morse[26] = { ".-", "-...", ... };` with `strcmp`. Index `i` is the letter `'A' + i`.
- The gaps are timed in SysTick too: count how long SW1 has been up since the last press.
- Sending to the board: read characters in the main loop (`UART0_ReadChar` blocks, so check the receive flag first, `!(UART0->FR & (1 << 4))`) and play them with the [elapsed-time check](/notes/non-blocking-timing), not delay loops, so SW1 still works meanwhile.
:::

<Checklist id="training-morse" title="Checklist">

- Does `...` `---` `...` tapped on SW1 appear as `SOS` in PuTTY?
- Is a long pause sent as a space?
- Does typing `HELLO` in PuTTY blink it on the blue LED with the right timing?
- Does SW1 still work while the board is blinking a message?

</Checklist>
