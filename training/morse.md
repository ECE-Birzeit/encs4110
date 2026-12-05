---
title: "Morse Code Transceiver"
short: "Morse code transceiver"
group: "Challenge Projects"
order: 1
description: "A challenge project: type a sentence in PuTTY and the board blinks it in Morse code; tap Morse on SW1 and the board decodes it back to letters over UART. UART receive interrupts, a one-shot timer, timing button presses, the ADC and a lookup table."
outline: deep
---

# Morse Code Transceiver

The board as a Morse station. Type a sentence in PuTTY and the green LED sends it in Morse code. Tap Morse on SW1 and the board listens, works out each letter from how long you pressed, and types it back in PuTTY. The knob sets the speed for both.

::: tip What it trains
**Level:** challenge project (after Experiment 10). Bigger than the levelled assignments: plan it on paper first, and build it in the order of the hints.

- UART in both directions, receiving by interrupt ([Experiment 10](/experiments/exp10-uart))
- A one-shot timer reloaded with a different length for every element ([Experiment 7](/experiments/exp7-timers))
- Measuring how long a button is held, on both edges, with a 1 ms SysTick clock ([Non-blocking timing](/notes/non-blocking-timing))
- The ADC setting the speed ([Experiment 9](/experiments/exp9-adc)), a lookup table, and two state machines running at once
:::

## Morse code in one figure

Each letter is a short pattern of **dots** and **dashes**. Everything is measured in one time **unit**: a dot is 1 unit on, a dash 3. Between the parts of one letter the LED is off for 1 unit, between letters for 3, and between words for 7.

![Morse timing for the text HI A on the LED, in units. H is four dots, I two dots, A a dot and a dash. A dot is on for 1 unit and a dash for 3. Inside a letter the LED is off for 1 unit between elements, between letters for 3 units, and between words for 7. The knob sets one unit between 60 and 240 ms.](/images/training/morse-timing.svg)

The codes for A–Z and 0–9 are already in the starter, as the `MORSE` table.

## Task

No wiring beyond Experiment 9's potentiometer on PE3: the LEDs and buttons are the onboard ones, and UART0 goes over the USB cable to PuTTY (115200 baud, as in Experiment 10).

**Sending**

- Characters you type in PuTTY are **echoed** back, so you see what you type. **Backspace** removes the last one.
- **Enter** sends the line in Morse on the **green LED** (PF3), with the timing in the figure. Lowercase letters are sent as uppercase, a space is a word gap, and anything not in the table is skipped.
- While a line is being sent, the board prints `sending...`, ignores new typing, and prints `done` at the end.

**Receiving**

- **SW1** is the Morse key. The **red LED** (PF1) is on while you hold it, so you can see your own keying.
- A press shorter than **2 units** is a dot; 2 units or longer is a dash.
- After a release, a gap of **3 units** ends the letter: the board prints it, or `?` if the pattern isn't in the table. A gap of **7 units** also prints a space.

![Reading Morse from SW1, in units. A press shorter than 2 units is a dot, 2 units or longer a dash. After a release, a gap of 3 units ends the letter and the board prints it; a gap of 7 units also prints a space. In the example, a long press then a short one, then a 3-unit pause, prints N; one short press then a long pause prints E and a space.](/images/training/morse-keying.svg)

**Speed and SW2**

- **The knob** sets the unit from **60 ms** (fast, 20 words per minute) to **240 ms** (slow, 5 words per minute). Sending and receiving both use it.
- **SW2** prints the current speed, for example `unit 120 ms, 10 wpm` (words per minute = 1200 / unit in ms).
- UART, timer, ADC and button interrupts, debounced buttons, an empty main loop.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add `uart.c` and `uart.h` from Experiment 10 to the project, and add variables, states and functions as you need them.

<<< @/snippets/training/morse.c{c}

## Stretch goals

- **A buzzer:** a piezo buzzer on a PWM pin, sounding a 700 Hz tone with the LED ([PWM](/extras/pwm)).
- **Loopback:** connect the green LED's timing to the receiver in software, so whatever you type is decoded back. If the text comes back the same, your two halves agree.
- **Learn the speed:** instead of the knob, take the unit from the length of the dots you tap, averaged over the last few.
- **Prosigns:** `...-.-` (end of work) blinks the RGB LED white, and `........` (8 dots, an error) deletes the last printed letter.

::: details Hints
- **Build it in halves.** First the sending, with a fixed unit; then the receiving; then the knob and SW2. Each half works without the other.
- **Sending as a list of elements.** On Enter, turn the line into a list of signed lengths in units: `+1` for a dot, `+3` for a dash, `-1`, `-3`, `-7` for the gaps. The timer handler takes the next one, sets the LED (on for positive, off for negative), loads `TAILR` with `length * unit_ms * 50000 - 1` (50 MHz clock, as in Experiment 7), and starts the one-shot again. An empty list means `done`.
- **The UART receive interrupt** is three lines on top of `UART0_Init()`: `UART0->IM |= (1 << 4);` (RXIM), `NVIC_EnableIRQ(UART0_IRQn);`, and in `UART0_Handler`, read `UART0->DR` and clear with `UART0->ICR = (1 << 4);`. Enter arrives as `'\r'`, Backspace as `0x08` or `0x7F`.
- **Timing the key.** Count milliseconds in `SysTick_Handler`. Interrupt SW1 on both edges (`IBE` bit 4); in the handler, read the pin to know which edge it was. On a press, note the time; on a release, the press length decides dot or dash, added to a small string like `"-."`.
- **The end of a letter** is the absence of a press, so no button interrupt will tell you. Check it in `SysTick_Handler`: if the pattern isn't empty and 3 units have passed since the release, decode and print it. Print the space at 7 units, once.
- **Debouncing on both edges:** after an edge, mask SW1 for 20 ms as in [Debouncing with SysTick](/notes/debouncing), then read the pin's level instead of assuming which edge comes next.
- **`Decode()`** walks the `MORSE` table with `strcmp()` from `<string.h>`: index 0–25 is `'A' + i`, 26–35 is `'0' + i - 26`.
- **Printing from a handler** with `UART0_WriteChar()` is fine for a few characters at 115200 baud: one character takes under 0.1 ms.
:::

<Checklist id="training-morse" title="Checklist">

- Does typing in PuTTY echo, and does Enter send the line on the green LED with dots, dashes and gaps that look right?
- At the slowest knob setting, can you read `SOS` (`... --- ...`) by eye?
- Does tapping on SW1 print the right letters, a space after a long pause, and `?` for a pattern that isn't a letter?
- Does the knob change both the sending speed and what counts as a dash, and does SW2 print the speed?
- Is the main loop empty, with everything in the handlers?

</Checklist>
