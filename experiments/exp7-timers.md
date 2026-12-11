---
title: "Hardware Timers and Timing Control"
short: "Hardware Timers"
description: "This experiment introduces precise timing control using the TM4C123’s SysTick timer and General-Purpose Timer Modules (GPTM)."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.7"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=704"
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

**Lab Notes for this experiment:** [Timer maths](/notes/timer-maths), [Non-blocking timing](/notes/non-blocking-timing), [State machines](/notes/state-machines).

### Pre-lab quiz

Answer these before the lab. Everything you need is in the box above.

<PrelabQuiz id="exp7" title="Before the lab">

1. What happens when a periodic timer counts down to 0?
   - [x] It sets a flag, interrupts if enabled, and reloads
   - [ ] It stops until the program restarts it
   - [ ] It starts counting up
   - [ ] It resets the microcontroller
   > Periodic mode reloads the start value and keeps going, so the interrupt repeats at a fixed rate.

2. For a 1 ms SysTick tick at 50 MHz, what goes in `LOAD`?
   - [ ] 50,000
   - [x] 49,999
   - [ ] 50
   - [ ] 49,999,999
   > 1 ms at 50 MHz is 50,000 ticks, and `LOAD` = ticks − 1 because the count includes 0.

3. Why can't SysTick alone give a 1 s interrupt at 50 MHz?
   - [x] It is a 24-bit counter, so its longest period is about 0.335 s
   - [ ] It has no interrupt
   - [ ] It only counts up
   - [ ] It runs at 16 MHz
   > The largest 24-bit value is 16,777,215 ticks, which is 0.335 s at 50 MHz. Use a GPTM or count SysTick interrupts.

4. A 32-bit periodic GPTM has `TAILR` = 24,999,999 at 50 MHz. How often does it interrupt?
   - [ ] Every 1 s
   - [x] Every 0.5 s
   - [ ] Every 25 ms
   - [ ] Every 0.25 s
   > T = (`TAILR` + 1) / 50 MHz = 25,000,000 / 50,000,000 = 0.5 s.

5. In 16-bit mode, `TAPR` = 249 and `TAILR` = 49,999. What is the period?
   - [ ] 1 s
   - [ ] 2.5 ms
   - [x] 0.25 s
   - [ ] 0.5 s
   > T = (49,999 + 1)(249 + 1) / 50 MHz = 12,500,000 / 50,000,000 = 0.25 s.

6. Timer1A is interrupt 21. Which line enables it in the NVIC?
   - [x] `NVIC->ISER[0] = (1 << 21);`
   - [ ] `TIMER1->IMR = (1 << 21);`
   - [ ] `NVIC->ISER[0] = 21;`
   - [ ] `TIMER1->CTL = (1 << 21);`
   > Each bit of `ISER[0]` enables one interrupt number. `NVIC_EnableIRQ(TIMER1A_IRQn)` does the same.

7. `TIMER1A_Handler` starts with `TIMER1->ICR = (1 << 0);`. What happens if you leave that line out?
   - [ ] The timer stops after one interrupt
   - [x] The handler runs again and again and the main loop never runs
   - [ ] Nothing changes
   - [ ] The period doubles
   > The time-out flag stays set, so the interrupt is still pending when the handler returns.

</PrelabQuiz>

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

::: details Code explanation
**Step 1: The counter and the LED**

```c
volatile uint32_t systick_counter = 0;

int main(void)
{
    SYSCTL->RCGCGPIO |= (1 << 5);
    while ((SYSCTL->PRGPIO & (1 << 5)) == 0);

    GPIOF->DIR |= (1 << 3);
    GPIOF->DEN |= (1 << 3);
```

`systick_counter` is `volatile` because the handler changes it: the compiler must read it from memory every time. Port F's clock is turned on, and PF3 (green) becomes a digital output.

**Step 2: Start SysTick**

```c
SysTick->LOAD = 5000000 - 1;
SysTick->VAL  = 0;
SysTick->CTRL = (1 << 2) | (1 << 1) | (1 << 0);
```

SysTick counts down from `LOAD` to 0, so `5000000 - 1` gives 5,000,000 clocks: 100 ms at 50 MHz. `VAL = 0` clears the current count, so the first period is a full one. In `CTRL`, bit 2 picks the system clock, bit 1 turns on the interrupt, and bit 0 starts the counter: together `0x07`.

**Step 3: The handler**

```c
void SysTick_Handler(void)
{
    systick_counter += 100;
    GPIOF->DATA ^= (1 << 3);
}
```

It runs by itself every 100 ms. SysTick has no flag to clear: the core clears it when the handler starts. `+= 100` keeps the time in milliseconds, and `^=` toggles PF3, so the LED changes every 100 ms.
:::

### Example 2: Maximum 16-bit Delay with GPTM

This example configures TIMER1 in 16-bit periodic mode with maximum prescaler to achieve the longest possible delay and toggles the blue LED (PF2).

::: code-group
<<< @/snippets/timers/timers.c{c} [main.c]
<<< @/snippets/timers/timers_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: Clocks and the LED**

```c
SYSCTL->RCGCGPIO  |= (1 << 5);
SYSCTL->RCGCTIMER |= (1 << 1);
while ((SYSCTL->PRGPIO  & (1 << 5)) == 0);
while ((SYSCTL->PRTIMER & (1 << 1)) == 0);

GPIOF->DIR |= (1 << 2);
GPIOF->DEN |= (1 << 2);
```

Port F and Timer1 each need their clock: bit 5 of `RCGCGPIO` and bit 1 of `RCGCTIMER`. The two `while` loops wait until both are ready. PF2 (blue) becomes a digital output.

**Step 2: Set up Timer1A**

```c
TIMER1->CTL  &= ~(1 << 0);
TIMER1->CFG   = 0x4;
TIMER1->TAMR  = 0x2;
TIMER1->TAPR  = 0xFF;
TIMER1->TAILR = 0xFFFF;
```

`CTL &= ~(1 << 0)` clears `TAEN`, stopping the timer while it's set up. `CFG = 0x4` picks 16-bit mode, and `TAMR = 0x2` makes it periodic, counting down. `TAPR = 0xFF` divides the clock by 256 and `TAILR = 0xFFFF` counts 65,536 of those ticks:

$$
T = \frac{65{,}536 \times 256}{50{,}000{,}000} \approx 0.335\ \text{s}
$$

That's the longest a 16-bit timer can count.

**Step 3: Turn on its interrupt, and start**

```c
TIMER1->ICR   = (1 << 0);
TIMER1->IMR  |= (1 << 0);
NVIC->ISER[0] = (1 << 21);
TIMER1->CTL  |= (1 << 0);
```

`ICR` clears an old time-out flag, and bit 0 of `IMR` (`TATOIM`) turns on the time-out interrupt. Timer1A is interrupt 21, so bit 21 of `ISER[0]` lets it reach the CPU. Setting `TAEN` starts the count.

**Step 4: The handler**

```c
void TIMER1A_Handler(void)
{
    if (TIMER1->MIS & (1 << 0))
    {
        GPIOF->DATA ^= (1 << 2);
        TIMER1->ICR = (1 << 0);
    }
}
```

`MIS` bit 0 says the timer ran out. The handler toggles PF2 and clears the flag in `ICR`, so the blue LED changes every 0.335 s.
:::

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
