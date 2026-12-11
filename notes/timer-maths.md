---
title: "Timer Maths"
short: "Timer maths"
group: "Peripherals"
order: 2
description: "Turn a time into a LOAD, TAILR or TAPR value at 50 MHz: the formulas, a table of ready values, choosing a prescaler, the longest period of each timer, periods longer than that, speeds set from a potentiometer, and UART baud divisors."
outline: deep
---

# Timer Maths

Printable version: [PDF](/notes/encs4110_timer-maths.pdf), without the quiz.

Every timer value on this site comes from one fact: the system clock runs at **50 MHz**, so one clock tick is **20 ns** and one second is **50,000,000 ticks**. Keil's `system_TM4C123.c` sets that clock up before `main`; the variable `SystemCoreClock` holds it.

## The formula

A timer counts down from its load value to 0, then reloads. The count includes 0, so the load value is **one less** than the number of ticks:

$$
\text{ticks} = t \times 50\,000\,000 \qquad \text{LOAD} = \text{ticks} - 1
$$

For 0.5 s: 0.5 × 50,000,000 = 25,000,000 ticks, so `TAILR = 25000000 - 1`. Write the `- 1` in the code rather than working out 24,999,999: the number of ticks stays visible.

## Ready values

| Period | Ticks | SysTick `LOAD` | GPTM 32-bit `TAILR` |
| --- | --- | --- | --- |
| 1 µs | 50 | `50 - 1` | `50 - 1` |
| 1 ms | 50,000 | `50000 - 1` | `50000 - 1` |
| 10 ms | 500,000 | `500000 - 1` | `500000 - 1` |
| 20 ms | 1,000,000 | `1000000 - 1` | `1000000 - 1` |
| 100 ms | 5,000,000 | `5000000 - 1` | `5000000 - 1` |
| 250 ms | 12,500,000 | `12500000 - 1` | `12500000 - 1` |
| 0.5 s | 25,000,000 | Too big | `25000000 - 1` |
| 1 s | 50,000,000 | Too big | `50000000 - 1` |
| 10 s | 500,000,000 | Too big | `500000000 - 1` |

## The longest period of each timer

| Timer | Counter | Most ticks | Longest period |
| --- | --- | --- | --- |
| SysTick | 24-bit | 2<sup>24</sup> = 16,777,216 | 0.335 s |
| GPTM, 16-bit, no prescaler | 16-bit | 65,536 | 1.31 ms |
| GPTM, 16-bit, prescaler 256 | 16 + 8 bits | 65,536 × 256 | 0.335 s |
| GPTM, 32-bit | 32-bit | 2<sup>32</sup> | 85.9 s |

If your period is longer than the timer can count, use the 32-bit GPTM, or count interrupts (below).

## 16-bit mode with a prescaler

In 16-bit mode (`CFG = 0x4`), the 8-bit prescaler `TAPR` divides the clock first:

$$
\text{ticks} = (\text{TAILR} + 1) \times (\text{TAPR} + 1)
$$

Both brackets must fit: `TAILR + 1` up to 65,536 and `TAPR + 1` up to 256. To find them:

1. Work out the ticks: 0.25 s is 12,500,000.
2. Divide by 65,536 and round up: 12,500,000 / 65,536 = 190.7, so the prescaler must be **at least 191**.
3. Pick a divisor from 191 to 256 that divides the ticks evenly, for an exact period: **250**. 12,500,000 / 250 = 50,000.
4. `TAPR = 250 - 1`, `TAILR = 50000 - 1`.

Round numbers like 200 and 250 usually divide evenly. If nothing does, round `TAILR`: the error is under one prescaled tick.

## Longer than the timer: count interrupts

A 1 ms tick and a counter give any period, and several periods from one timer:

```c
volatile uint32_t ms = 0;

void SysTick_Handler(void)                      // Every 1 ms: LOAD = 50000 - 1
{
	ms++;
	if (ms % 2000 == 0)                         // Every 2 s
		GPIOF->DATA ^= (1 << 1);
	if (ms % 300 == 0)                          // Every 300 ms
		GPIOF->DATA ^= (1 << 2);
}
```

[Non-Blocking Timing](./non-blocking-timing) shows the same idea in the main loop.

## Blinking: period or frequency?

A toggle every *t* seconds gives a blink period of **2t**: on for *t*, off for *t*. So:

| You're asked for | Toggle every | `TAILR` (32-bit) |
| --- | --- | --- |
| Blink at 1 Hz (once a second) | 0.5 s | `25000000 - 1` |
| Blink at 2 Hz | 0.25 s | `12500000 - 1` |
| LED on for 1 s, off for 1 s | 1 s | `50000000 - 1` |
| f Hz | 1 / (2f) s | `50000000 / (2 * f) - 1` |

## Speed from a potentiometer

To map an ADC reading (0–4095) to a period between `T_MIN` and `T_MAX` ticks, scale linearly:

$$
\text{ticks} = T_{\min} + \frac{\text{raw} \times (T_{\max} - T_{\min})}{4095}
$$

```c
#define T_MIN   (5000000)                       // 100 ms
#define T_MAX   (50000000)                      // 1 s

uint32_t ticks = T_MIN + (uint64_t)raw * (T_MAX - T_MIN) / 4095;
TIMER0->TAILR = ticks - 1;
```

- `raw * (T_MAX - T_MIN)` is 4095 × 45,000,000, far beyond 32 bits: the `(uint64_t)` cast keeps the product from wrapping. Without it the speed jumps around as you turn the knob.
- Write `TAILR` in the timer's own handler, right after clearing its flag, so the new period starts at a period boundary.
- A noisy reading makes the speed jitter: see [Noisy ADC Readings](./adc-noise).

## Same clock, other modules

### UART baud rate

$$
\text{divisor} = \frac{50\,000\,000}{16 \times \text{baud}} \qquad \text{IBRD} = \text{whole part} \qquad \text{FBRD} = \text{round}(\text{fraction} \times 64)
$$

| Baud | Divisor | `IBRD` | `FBRD` |
| --- | --- | --- | --- |
| 9600 | 325.52 | 325 | 33 |
| 115200 | 27.13 | 27 | 8 |

### Busy-wait delays

A `for` loop "delay" depends on the compiler and its optimisation level, so it's never exact. When the time matters, use a timer.

## Common mistakes

::: details Forgetting the `- 1`
`LOAD = 50000` gives 50,001 ticks per period. Over a minute of a 1 ms tick, that's 1.2 ms late.
:::

::: details Using 16 MHz
16 MHz is the clock **before** the PLL is set up. Every project on this site runs at 50 MHz; to check, add `SystemCoreClock` to the Watch window.
:::

::: details A value too big for SysTick
`SysTick->LOAD = 50000000 - 1` keeps only the low 24 bits and gives a strange, short period. SysTick tops out at 0.335 s.
:::

::: details 16-bit mode without a prescaler
With `CFG = 0x4` and `TAPR = 0`, the longest period is 1.31 ms. Set `TAPR`, or use 32-bit mode.
:::

## Check yourself

<PrelabQuiz id="note-timer-maths" title="Five questions on timer maths">

1. An LED must blink at 2 Hz (on, off, on, off: two full blinks a second) by toggling in a 32-bit timer's handler. What goes in `TAILR`?
   - [ ] 24,999,999
   - [x] 12,499,999
   - [ ] 12,500,000
   - [ ] 6,249,999
   > A 2 Hz blink has a 0.5 s period, so the LED toggles every 0.25 s: 12,500,000 ticks, minus 1.

2. What is the longest period SysTick can give at 50 MHz?
   - [ ] 1.31 ms
   - [x] About 0.335 s
   - [ ] About 1 s
   - [ ] About 85.9 s
   > SysTick is 24-bit: 16,777,216 ticks at 20 ns each is 0.335 s.

3. Which 16-bit-mode values give exactly 0.1 s?
   - [x] `TAPR` = 99, `TAILR` = 49,999
   - [ ] `TAPR` = 100, `TAILR` = 50,000
   - [ ] `TAPR` = 0, `TAILR` = 4,999,999
   - [ ] `TAPR` = 49, `TAILR` = 99,999
   > 0.1 s is 5,000,000 ticks = 100 × 50,000, so both registers hold their count minus 1. `TAILR` can't go above 65,535 in 16-bit mode.

4. Why does the potentiometer-to-period formula cast to `uint64_t`?
   - [ ] So the result can be negative
   - [x] Because `raw * (T_MAX - T_MIN)` is bigger than 32 bits can hold
   - [ ] Because `TAILR` is a 64-bit register
   - [ ] To make the division round up
   > 4095 × 45,000,000 is about 184 billion; a 32-bit product would wrap round and give a wrong period.

5. What goes in `IBRD` for 9600 baud at 50 MHz?
   - [ ] 27
   - [ ] 5208
   - [x] 325
   - [ ] 33
   > 50,000,000 / (16 × 9600) = 325.52: the whole part is `IBRD`, and 0.52 × 64 rounds to 33 for `FBRD`.

</PrelabQuiz>
