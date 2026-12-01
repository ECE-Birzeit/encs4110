---
title: "Combination Safe"
short: "Combination safe"
order: 5
description: "A training assignment: a combination lock dialled with the rotary encoder, shown on the I2C LCD, with a lockout after wrong tries. QEI, the LCD, a state machine and a servo or LED for the bolt."
outline: deep
---

# Combination Safe

Dial a three-number combination with the knob, like a real safe: right to the first number, left to the second, right to the third. Get it right and the safe opens; get it wrong three times and it locks you out.

::: tip What it trains
**Level:** 4 of 4 (after the extras)

- The rotary encoder: position and direction ([QEI](/extras/qei))
- The I2C LCD ([I2C LCD](/extras/i2c-lcd))
- A state machine with timeouts ([Non-blocking timing](/notes/non-blocking-timing))
- Optional: a servo for the bolt, with [PWM](/extras/pwm)
:::

## What it does

The combination is three numbers from 0 to 19, one per click of the knob (one turn is 20 clicks). It's set in the code, for example `{ 7, 15, 3 }`.

```text
LOCKED   07 15 --
Turn left
```

1. Line 1 shows the state and the numbers dialled so far. Line 2 tells you what to do.
2. **Turn right** (clockwise) to the first number and **press the knob** to enter it.
3. **Turn left** to the second number and press. Turning the wrong way for a number is allowed, but the number only counts if the last turn before the press was the right direction.
4. **Turn right** to the third number and press.
5. **Right combination:** `OPEN`, the green LED (or a servo moves the bolt), and after 10 s it locks again by itself.
6. **Wrong:** `WRONG`, red LED for a second, and back to the first number. After **3 wrong tries** in a row, `LOCKED OUT` with a 30-second countdown on line 2, during which the knob does nothing.
7. While open, a long press on the knob lets you set a **new combination** the same way.

## Stretch goals

- **Servo bolt:** a hobby servo on a PWM pin: 1 ms pulse locked, 2 ms open, every 20 ms ([PWM](/extras/pwm), timer extension for the 20 ms period).
- **Remember the code:** keep the combination when the board is reset, in the EEPROM (see the datasheet's EEPROM chapter).
- **Timeout:** if no knob movement for 15 s mid-combination, start again.
- **Doubling lockout:** each further lockout doubles the wait: 30 s, 60 s, 120 s...

::: details Hints
- Read the position as clicks, `QEI1->POS / 4`, with `MAXPOS = 79` so it wraps at 20 clicks like a dial. `STAT` bit 1 gives the direction of the last movement.
- States: `NUM1`, `NUM2`, `NUM3`, `OPEN`, `WRONG`, `LOCKOUT`, `SET_NEW`. Each knob press checks the number and the direction, then moves on.
- The knob's button is on PC4: debounce it as in [Debouncing with SysTick](/notes/debouncing), and detect the long press as in [Long presses](/notes/long-press).
- Redraw the LCD from the main loop only when the number or the state changes.
- Timeouts (10 s open, 30 s lockout) are a deadline compared with the millisecond clock, as in [Non-blocking timing](/notes/non-blocking-timing).
:::

<Checklist id="training-safe" title="Checklist">

- Does the LCD show each number as you turn, and the direction to turn next?
- Does the right combination open the safe, and does it lock itself after 10 s?
- Does a number dialled in the wrong direction count as wrong?
- Do three wrong tries lock it out for 30 s, with the knob ignored meanwhile?
- Can you set a new combination while it's open?

</Checklist>
