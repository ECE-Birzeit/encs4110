---
title: "Hardware Timers and Timing Control"
short: "Timers"
description: "This experiment introduces precise timing control using the TM4C123’s SysTick timer and General-Purpose Timer Modules (GPTM)."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.7"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=704"
preview: "/preview/exp7-timers"
part: "Part 2: TM4C123 LaunchPad"
---

# Hardware Timers and Timing Control

This experiment introduces precise timing control using the TM4C123’s SysTick timer and General-Purpose Timer Modules (GPTM). You will configure SysTick for periodic interrupts and millisecond timing, explore GPTM’s 16-bit and 32-bit modes with prescalers, and implement multiple independent timing tasks. By the end of this lab, you will understand how to select and configure timers for different timing requirements and implement timer-based interrupt-driven applications.

## Objectives

- Understand the role and limitations of the SysTick timer in the ARM Cortex-M4 core.
- Configure the SysTick timer for periodic interrupts and precise timing.
- Understand the architecture and capabilities of General-Purpose Timer Modules (GPTM).
- Configure GPTM in 16-bit and 32-bit modes for periodic and one-shot operation.
- Calculate timer periods using prescalers and reload values.
- Implement timer-based debouncing for mechanical switches.
- Use multiple timers to control independent timing tasks.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in [Chapter 7 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.7).

- **A timer counts down** from a load value to 0. At 0 it sets a flag, interrupts (if enabled), and reloads. The handler **must clear the flag**, or it runs again and again.
- **SysTick** is a 24-bit timer in the core. `LOAD` = ticks − 1, `VAL = 0`, `CTRL = 0x07` (system clock, interrupt, on). Its handler is `SysTick_Handler`. The shortcut `SysTick_Config(SystemCoreClock / 1000)` gives a 1 ms tick. Longest period at 50 MHz: about 0.335 s.
- **GPTM** (Timer0 to Timer5) is either one 32-bit timer or a 16-bit timer with an 8-bit prescaler:

$$
T_{32} = \frac{\text{TAILR} + 1}{50\,\text{MHz}} \qquad T_{16} = \frac{(\text{TAILR} + 1)(\text{TAPR} + 1)}{50\,\text{MHz}}
$$

- **GPTM setup, in order:** clock in `RCGCTIMER` and wait on `PRTIMER`; `CTL` TAEN = 0; `CFG` = `0x0` (32-bit) or `0x4` (16-bit); `TAMR` = `0x2` (periodic); `TAPR` (16-bit only); `TAILR`; `ICR = (1 << 0)`; `IMR |= (1 << 0)`; enable it in the NVIC; `CTL` TAEN = 1.
- **Interrupt numbers:** Timer0A is 19, Timer1A 21, Timer2A 23. For Timer1A: `NVIC->ISER[0] = (1 << 21)`, or `NVIC_EnableIRQ(TIMER1A_IRQn)`. The handler is `TIMER1A_Handler`, and it starts with `TIMER1->ICR = (1 << 0);`.
:::

## Examples

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, and make sure its blinking-LED test works.
:::

### Example 1: Millisecond Counter with SysTick Timer

This example configures the SysTick timer to generate interrupts every 100 ms and toggles the green LED (PF3) in the interrupt handler.

::: code-group
<<< @/snippets/timers/systick.c{c} [main.c]
<<< @/snippets/timers/systick_defines.c{c} [main_defines.c]
:::

**Explanation:**
- `SysTick->LOAD = 5000000 - 1;` sets the reload value for 100 ms at 50 MHz.
- `SysTick->VAL = 0;` clears the current counter value.
- `SysTick->CTRL = (1 << 2) | (1 << 1) | (1 << 0);` (`0x07`: CLK_SRC, INTEN, ENABLE) enables the timer with the processor clock and its interrupt.
- `SysTick_Handler()` is called every 100 ms and toggles the LED.
- `systick_counter` accumulates elapsed time in milliseconds (+100 per interrupt), which can be used for longer timing.

### Example 2: Maximum 16-bit Delay with GPTM

This example configures TIMER1 in 16-bit periodic mode with maximum prescaler to achieve the longest possible delay and toggles the blue LED (PF2).

::: code-group
<<< @/snippets/timers/timers.c{c} [main.c]
<<< @/snippets/timers/timers_defines.c{c} [main_defines.c]
:::

**Explanation:**
- `SYSCTL->RCGCTIMER |= (1 << 1);` enables the clock to Timer1, and the `PRTIMER` wait holds until it's ready.
- `TIMER1->CFG = 0x4;` selects 16-bit mode.
- `TIMER1->TAMR = 0x2;` configures periodic mode (count down).
- `TIMER1->TAPR = 0xFF;` sets the prescaler to its maximum (255, divisor = 256).
- `TIMER1->TAILR = 0xFFFF;` writes 65535, the 16-bit maximum.
- Period: $T = \frac{65536 \times 256}{50{,}000{,}000} \approx 0.335$ seconds.
- `NVIC->ISER[0] = (1 << 21);` enables the Timer1A interrupt (IRQ 21).
- `TIMER1A_Handler()` toggles the blue LED and clears the interrupt flag.

<Checklist id="examples" title="Examples checklist">

- Does Example 1 toggle the green LED every 100 ms?
- In the Watch window, does `systick_counter` grow by 100 with each interrupt?
- Does Example 2 toggle the blue LED about every 0.335 s?
- Can you work out that 0.335 s from `TAILR` and `TAPR`?

</Checklist>

## Lab work
### Lab work 1: Debouncing a Push Button with SysTick

Modify the SysTick example so that the RED LED (PF1) toggles only when SW1 (PF4) is pressed and properly debounced using the SysTick timer.

**Requirements:**
- Use `SysTick_Config(SystemCoreClock/1000)` to generate a 1 ms tick.
- Implement interrupt-driven GPIO input for SW1 (PF4) as in [Experiment 6](./exp6-gpio-interrupts).
- In the GPIO ISR, use a global millisecond counter to implement 150 ms debouncing.
- Only toggle the RED LED if at least 150 ms have elapsed since the last press.

**Hint:**
Declare global variables:
```c
volatile uint32_t global_ms = 0;
volatile uint32_t last_press_ms = 0;
```

In `SysTick_Handler()`, increment `global_ms`. In `GPIOF_Handler()`, check:
```c
if ((global_ms - last_press_ms) >= 150) {
    GPIOF->DATA ^= (1 << 1);  // Toggle RED LED
    last_press_ms = global_ms;
}
```

### Lab work 2: Multiple Blinking LEDs with GPTM

Use three GPTM timers (TIMER0A, TIMER1A, TIMER2A) to blink the three LEDs at different rates:
- **RED LED (PF1)**: Blink every 250 ms (use TIMER0A)
- **BLUE LED (PF2)**: Blink every 500 ms (use TIMER1A)
- **GREEN LED (PF3)**: Blink every 1000 ms (use TIMER2A)

**Requirements:**
- Configure each timer in 32-bit periodic mode.
- Calculate the `TAILR` values for each period at 50 MHz.
- Enable interrupts for each timer in the NVIC.
- Implement separate ISRs (`TIMER0A_Handler()`, `TIMER1A_Handler()`, `TIMER2A_Handler()`).
- Each ISR should toggle its corresponding LED and clear the interrupt flag.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: does the red LED toggle exactly once per SW1 press, debounced with SysTick?
- Lab work 2: do red, blue and green blink every 250, 500 and 1000 ms, each from its own timer?
- Did you work out the three `TAILR` values yourself?
- Does each handler clear its own timer's flag in `ICR`?
- Can you say why each timer needs its own handler?

</Checklist>
