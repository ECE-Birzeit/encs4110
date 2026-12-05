---
outline: deep
---

# Experiment Navigator

Explore the ENCS4110 Computer Design Laboratory experiments covering ARM assembly programming, embedded systems, and hardware interfacing using the **TM4C123GXL LaunchPad**.

Each experiment includes:
- **Lab Manual PDF** — Complete theory, background, and detailed procedure (official reference)
- **Online Procedure** — Quick access to code examples, steps, and implementation notes


## Experiments

Follow the experiments in order as they build from processor fundamentals to complete embedded applications.

| # | Experiment | Online Guide | Lab Manual |
|---|------------|--------------|------------|
| 01 | ARM Assembly Basics & Program Structure | [Open](./exp1-assembly-basics) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.1" target="_blank">Chapter 1</a> |
| 02 | Data Processing & Memory Operations | [Open](./exp2-data-processing) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.2" target="_blank">Chapter 2</a> |
| 03 | Branching & Loops | [Open](./exp3-branching-loops) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.3" target="_blank">Chapter 3</a> |
| 04 | Procedures & the Stack | [Open](./exp4-procedures-stack) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.4" target="_blank">Chapter 4</a> |
| 05 | TM4C123 Architecture & GPIO Output | [Open](./exp5-gpio-output) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.5" target="_blank">Chapter 5</a> |
| 06 | GPIO Inputs & External Interrupts | [Open](./exp6-gpio-interrupts) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.6" target="_blank">Chapter 6</a> |
| 07 | Hardware Timers & Timing Control | [Open](./exp7-timers) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.7" target="_blank">Chapter 7</a> |
| 08 | Character LCD Interface | [Open](./exp8-lcd) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.8" target="_blank">Chapter 8</a> |
| 09 | Analog-to-Digital Conversion (ADC) | [Open](./exp9-adc) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.9" target="_blank">Chapter 9</a> |
| 10 | UART Serial Communication | [Open](./exp10-uart) | <a href="/manual/encs4110_manual.pdf#nameddest=chapter.10" target="_blank">Chapter 10</a> |

## Lab Notes

Short notes on techniques that come up in several experiments.

- [Debouncing with SysTick](/notes/debouncing): every press counts once, for one button and for several
- [Long presses](/notes/long-press): react to a held button, with auto-repeat
- [Interrupts done right](/notes/interrupts): handler names, clearing flags, priorities, short handlers, `volatile`
- [Non-blocking timing](/notes/non-blocking-timing): several timed jobs at once, without delay loops
- [Bit operations](/notes/bit-operations): set, clear, toggle, test, fields, and the classic mistakes

## Training Assignments

Games and small projects that combine several experiments, for practice in your free time. They're at the level of the final exam: external LEDs, interrupt-driven buttons, timers and the ADC. Each has figures, the task, a starter in the exam's structure, stretch goals, hints, and a checklist. The challenge projects go beyond the exam: bigger programs that use most of Experiments 5–10 at once.

| Assignment | Level | Uses |
|------------|-------|------|
| [Binary counter](/training/counter) | 1 of 3 | External LEDs, button interrupts, debouncing |
| [Traffic light](/training/traffic-light) | 1 of 3 | A periodic timer, a state machine |
| [ADC colour picker](/training/colour-picker) | 2 of 3 | The ADC, interrupt-driven, picking a colour |
| [Electronic dice](/training/dice) | 2 of 3 | A one-shot timer, randomness |
| [Reaction-time game](/training/reaction-game) | 2 of 3 | A one-shot timer, a state machine |
| [ADC level meter](/training/level-meter) | 2 of 3 | The ADC, a bar graph, a timer for the peak |
| [ADC light scanner](/training/scanner) | 3 of 3 | The ADC setting a timer's speed, patterns |
| [Memory game](/training/simon) | 3 of 3 | Three external buttons and LEDs, timers, arrays |
| [LED Pong](/training/pong) | 3 of 3 | A timer that speeds up, the ADC, two players |
| [Morse code transceiver](/training/morse) | Challenge | UART both ways, a one-shot timer, timing button presses, the ADC |
| [Battleship over UART](/training/battleship) | Challenge | UART input parsing, 2D arrays, randomness, two timers, the ADC |

## Extra Experiments

Three more experiments that build on Experiments 6 and 7, in the same shape: two examples and one bigger task. They aren't in the lab manual; each has its own theory PDF.

| Experiment | Builds on | Online Guide | Theory |
|------------|-----------|--------------|--------|
| PWM with General-Purpose Timers | Experiment 7 (timers) | [Open](/extras/pwm) | <a href="/extras/encs4110_pwm.pdf" target="_blank">PDF</a> |
| I2C and Character LCD | Experiments 8 and 9 | [Open](/extras/i2c-lcd) | <a href="/extras/encs4110_i2c-lcd.pdf" target="_blank">PDF</a> |
| Quadrature Encoder Interface (QEI) | The PWM experiment | [Open](/extras/qei) | <a href="/extras/encs4110_qei.pdf" target="_blank">PDF</a> |

::: tip Lab Manual
The complete laboratory manual contains the theoretical background, hardware details, experiment objectives, and full procedures.

<a href="/manual/encs4110_manual.pdf" target="_blank">**Download Complete Lab Manual**</a>
:::


