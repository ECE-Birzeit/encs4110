---
title: "Binary Counter"
short: "Binary counter"
order: 1
description: "A training assignment: a 4-bit counter on four external LEDs, counted up and down with the two buttons. GPIO outputs, button interrupts and debouncing."
outline: deep
---

# Binary Counter

The warm-up from the mock final: four LEDs show a number in binary, and the two buttons count it up and down.

::: tip What it trains
**Level:** 1 of 4 (after Experiment 6)

- External LEDs on a GPIO port, written as a 4-bit number
- Button interrupts ([Experiment 6](/experiments/exp6-gpio-interrupts)) and debouncing ([Debouncing with SysTick](/notes/debouncing))
:::

![Four LEDs on PD0 to PD3: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.](/images/training/four-leds.svg)

![The count on the four LEDs, bit 3 on the left: 0x0 is all off, 0x1 lights bit 0, up to 0xF with all four lit, then back to 0x0. SW1 moves one step up, SW2 one step down.](/images/training/counter.svg)

## Task

Connect four LEDs to PD0–PD3 (or PC4–PC7), as in the first figure.

- **SW1** adds one to the counter, **SW2** subtracts one.
- The counter wraps around: 0xF + 1 is 0x0, and 0x0 − 1 is 0xF.
- The four LEDs always show the count in binary, bit 0 on PD0.
- Both buttons are interrupt-driven and debounced: one press changes the count by exactly one.

## Starter code

Port F, Port D and `show(value)` are provided. The structure of the past final exams: one function per job, empty for you to fill in. All the work happens in the handlers; the main loop stays empty.

<<< @/snippets/training/counter.c#yours{c}

::: details The whole starter program, with the provided part
<<< @/snippets/training/counter.c#full{c}
:::

## Stretch goals

- **Hold to repeat:** holding a button keeps counting, 5 steps a second ([Long presses](/notes/long-press)).
- **Show the sign:** count from −8 to +7 in two's complement, with the onboard red LED lit for negative numbers.
- **Part 2 of the mock final:** blink the count, at a rate from 1 Hz to 5 Hz set by a potentiometer. See the [light scanner](/training/scanner) for the ADC side.

::: details Hints
- `Interrupt_Config()` is Experiment 6's interrupt setup for PF4 and PF0: `IS`, `IBE`, `IEV`, `ICR`, `IM`, and the NVIC.
- Wrapping: `count = (count + 1) & 0xF;` and `count = (count - 1) & 0xF;`.
- Debounce as in [Debouncing with SysTick](/notes/debouncing), Example 2: mask the button in the handler, and let SysTick unmask it 20 ms after the release.
:::

<Checklist id="training-counter" title="Checklist">

- Does SW1 count up through all 16 values, and wrap from 0xF to 0x0?
- Does SW2 count down, and wrap from 0x0 to 0xF?
- Ten fast presses: does the count move by exactly ten?
- Is the count still right after holding a button down for a few seconds?

</Checklist>
