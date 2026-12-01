---
title: "GPIO Inputs and Interrupt Handling"
short: "GPIO Interrupts"
description: "This experiment extends GPIO functionality to inputs and introduces interrupt-driven programming."
outline: deep
lastUpdated: true
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.6"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=649"
preview: "/preview/exp6-gpio-interrupts"
part: "Part 2: TM4C123 LaunchPad"
---

# GPIO Inputs and Interrupt Handling

This experiment extends GPIO functionality to inputs and introduces interrupt-driven programming. You will configure GPIO pins to read mechanical switches using both polling and interrupt approaches, implement software debouncing techniques, write interrupt service routines, and enable GPIO interrupts in the NVIC. By the end of this lab, you will understand how to implement both polling and interrupt-driven input handling, and write responsive embedded applications that react to external events in real time.

## Objectives

- Configure GPIO inputs with digital enable and internal pull resistors.
- Read switches via polling with software debouncing.
- Configure edge-triggered GPIO interrupts and write minimal ISRs.
- Enable and manage interrupts in the NVIC (IRQ mapping, ISER).
- Unlock and configure protected pins (PF0/NMI) for general-purpose use.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in [Chapter 6 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.6).

- **Inputs:** SW1 (PF4) and SW2 (PF0) connect to GND when pressed, so turn on their pull-ups (`GPIOPUR`). A pressed button reads **0**.
- **PF0 is locked.** Before setting it up: `GPIOF->LOCK = 0x4C4F434B;` then `GPIOF->CR |= (1 << 0);`.
- **Pin setup:** clock (`RCGCGPIO` bit 5, then wait on `PRGPIO`), `DIR` bit = 0 for inputs and 1 for LEDs, `DEN` = 1, `PUR` = 1 for the switches.
- **Polling** reads `GPIOF->DATA` in a loop: simple, but the CPU does nothing else.
- **Interrupt setup, in order:** `IS` = 0 (edge), `IBE` = 0 and `IEV` = 0 (falling edge only: the press), `ICR` = 1 (clear old flags), `IM` = 1 (unmask), then enable Port F in the NVIC: it's interrupt 30, so `NVIC->ISER[0] = (1 << 30)` or `NVIC_EnableIRQ(GPIOF_IRQn)`.
- **The handler** is `GPIOF_Handler`. Check `GPIOF->MIS` to see which pin caused it, and **clear its flag** with `GPIOF->ICR`, or the handler runs again and again.
- **Bouncing:** one press makes several edges. Wait a few milliseconds after a press before accepting the next one.
:::

## Examples

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, and make sure its blinking-LED test works.
:::

### Example 1: Reading Switch Input Using Polling

This example continuously polls the state of SW1 (PF4) and turns on the red LED (PF1) when the button is pressed.

::: code-group
<<< @/snippets/gpio/polling.c{c} [main.c]
<<< @/snippets/gpio/polling_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: Turn on Port F's clock**

```c
SYSCTL->RCGCGPIO |= (1 << 5);
while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
```

`|= (1 << 5)` sets bit 5 of `RCGCGPIO` and leaves the other ports alone. The `while` loop then waits until bit 5 of `PRGPIO` reads 1: Port F is ready to use.

**Step 2: Set up the LED and the switch**

```c
GPIOF->PUR |= (1 << 4);
GPIOF->DIR |= (1 << 1);
GPIOF->DIR &= ~(1 << 4);
GPIOF->DEN |= (1 << 1) | (1 << 4);
```

`PUR |= (1 << 4)` turns on SW1's pull-up, so PF4 reads 1 when SW1 is up and 0 when it's pressed. In `DIR`, `|= (1 << 1)` makes PF1 an output and `&= ~(1 << 4)` makes PF4 an input. `DEN` turns on both pins' digital function.

**Step 3: Check the switch over and over**

```c
while (1)
{
    if ((GPIOF->DATA & (1 << 4)) == 0)
        GPIOF->DATA |= (1 << 1);
    else
        GPIOF->DATA &= ~(1 << 1);
}
```

`GPIOF->DATA & (1 << 4)` keeps only PF4's bit. `== 0` means SW1 is pressed, so the LED goes on; otherwise it goes off. The CPU does nothing but this check: that's **polling**.
:::

### Example 2: Interrupt-Driven Switch Input

This example configures SW1 and SW2 to generate interrupts on button presses and toggles the green LED in the ISR.

::: code-group
<<< @/snippets/gpio/interrupt.c{c} [main.c]
<<< @/snippets/gpio/interrupt_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: Clock, and unlock PF0**

```c
SYSCTL->RCGCGPIO |= (1 << 5);
while ((SYSCTL->PRGPIO & (1 << 5)) == 0);

GPIOF->LOCK = 0x4C4F434B;
GPIOF->CR  |= (1 << 0);
GPIOF->LOCK = 0;
```

The clock lines are Example 1's. PF0 (SW2) is locked at reset. Writing the key `0x4C4F434B` ("LOCK" in ASCII) to `LOCK` opens `CR`, `CR |= (1 << 0)` lets PF0 be changed, and writing `0` locks it again.

**Step 2: Set up the LED and both switches**

```c
GPIOF->DIR |= (1 << 3);
GPIOF->DIR &= ~((1 << 4) | (1 << 0));
GPIOF->DEN |= (1 << 3) | (1 << 4) | (1 << 0);
GPIOF->PUR |= (1 << 4) | (1 << 0);
```

PF3 (green) becomes an output. `~((1 << 4) | (1 << 0))` clears two bits at once, so PF4 and PF0 become inputs. Both switches get pull-ups: they read 0 when pressed.

**Step 3: Choose which edge interrupts**

```c
GPIOF->IS  &= ~((1 << 4) | (1 << 0));
GPIOF->IBE &= ~((1 << 4) | (1 << 0));
GPIOF->IEV &= ~((1 << 4) | (1 << 0));
GPIOF->ICR  = (1 << 4) | (1 << 0);
GPIOF->IM  |= (1 << 4) | (1 << 0);
```

`IS = 0` makes the pins edge-sensitive, `IBE = 0` picks one edge, and `IEV = 0` makes it the falling edge: the press. `ICR` clears any old flag. It's written with `=`, not `|=`: writing 1 clears a flag and 0 does nothing. Last, `IM` unmasks the two pins.

**Step 4: Enable Port F in the NVIC**

```c
NVIC->ISER[0] = (1 << 30);

while (1)
{
}
```

Port F is interrupt 30, so bit 30 of `ISER[0]` lets it reach the CPU. `NVIC_EnableIRQ(GPIOF_IRQn)` does the same. The main loop is empty: all the work happens in the handler.

**Step 5: The handler**

```c
void GPIOF_Handler(void)
{
    if (GPIOF->MIS & (1 << 4))
    {
        GPIOF->DATA |= (1 << 3);
        GPIOF->ICR = (1 << 4);
    }
    if (GPIOF->MIS & (1 << 0))
    {
        GPIOF->DATA &= ~(1 << 3);
        GPIOF->ICR = (1 << 0);
    }
}
```

The name must be exactly `GPIOF_Handler`. `MIS` says which pin caused the interrupt, and both are checked, because both can be waiting at once. SW1 turns green on, SW2 turns it off. Each `ICR` write clears that pin's flag: without it, the handler runs again as soon as it returns.
:::

<Checklist id="examples" title="Examples checklist">

- Does Example 1 light the red LED only while SW1 is held?
- Does Example 2 toggle the green LED on both SW1 and SW2?
- Did you find where the handler reads `MIS` to tell the two buttons apart?
- Can you say why PF0 has to be unlocked before SW2 can be used?

</Checklist>

## Lab work
### Lab work 1: Toggle LED Using Polling

Modify Example 1 to toggle the green LED (PF3) with each press of SW1 (PF4). The LED should change state (ON→OFF or OFF→ON) every time the button is pressed and released.

**Requirements:**
- Use polling to detect button presses.
- Implement software debouncing by adding a 20 ms delay after detecting a press.
- Toggle the LED state instead of simply turning it on or off.
- Ensure the LED changes state only once per button press.

### Lab work 2: LED Sequence Using Interrupts

Modify Example 2 to cycle through LED colors using interrupts:
- Pressing SW1 (PF4) cycles through: **Red → Blue → Green → Red...**
- Pressing SW2 (PF0) cycles through: **Yellow → Magenta → Cyan → Yellow...**

**Requirements:**
- Use interrupt-driven input handling.
- Maintain separate state variables for each button's LED sequence.
- Update the LED color in the ISR based on the current state.
- Clear interrupt flags properly to avoid repeated triggering.

**Hint:**
Use a global variable (e.g., `sw1_state`) to track the current position in the sequence. In the ISR, increment the state and use a switch-case or modulo operation to cycle through colors. Refer to the LED color table in [Experiment 5](./exp5-gpio-output) for LED color codes.

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: does the green LED toggle exactly once per SW1 press, by polling with a 20 ms debounce?
- Lab work 2: does SW1 cycle red, blue, green, and SW2 yellow, magenta, cyan, each with its own state?
- Does the handler clear each button's flag in `ICR`?
- Can you say why the delay after a press stops one press from counting twice?

</Checklist>
