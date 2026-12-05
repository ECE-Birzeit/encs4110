---
title: "Battleship over UART"
short: "Battleship over UART"
group: "Challenge Projects"
order: 2
description: "A challenge project: the board hides three ships on a 6x6 grid and you hunt them by typing shots in PuTTY. The grid redrawn as text, shots left in binary on four LEDs, hits on the RGB LED. UART input parsing, 2D arrays, randomness, timers and the ADC."
outline: deep
---

# Battleship over UART

The board hides three ships on a 6×6 grid. You type a shot like `C4` in PuTTY, and the board answers hit or miss and redraws the grid. Sink all three before you run out of shots. The four LEDs count down your shots, and the knob decides how many you get.

::: tip What it trains
**Level:** challenge project (after Experiment 10). Bigger than the levelled assignments: plan it on paper first, and build it in the order of the hints.

- UART in both directions: reading a typed line by interrupt and answering in text ([Experiment 10](/experiments/exp10-uart))
- 2D arrays, placing ships at random without overlaps, and checking whether a ship is sunk
- Two timers, a one-shot and a periodic one ([Experiment 7](/experiments/exp7-timers)), and the ADC ([Experiment 9](/experiments/exp9-adc))
- External LEDs showing a number in binary, and a game state machine
:::

![Four LEDs on PD0 to PD3: each pin goes through a 330 ohm resistor to an LED, and every LED goes to GND. PD0 is J3.3, PD1 J3.4, PD2 J3.5, PD3 J3.6, GND J3.2. PC4 to PC7 (J4.4 to J4.7) work the same way.](/images/training/four-leds.svg)

![Battleship over UART. Left: PuTTY shows the 6 by 6 grid, rows A to F and columns 1 to 6, after a few shots: dots are cells not shot yet, o is a miss, X is a hit. The player typed C4 and the board answered hit, then C5 and the board answered hit and sunk, 2 ships left, 11 shots left. Right: the four LEDs show the shots left in binary, 1011 for 11; the RGB LED flashes red for a hit and blue for a miss; SW1 starts a new game and SW2 reveals the ships; the knob sets the number of shots, 10 to 15, for the next game.](/images/training/battleship.svg)

## Task

Connect four LEDs to PD0–PD3 (as in the first figure) and a potentiometer to PE3, as in [Experiment 9](/experiments/exp9-adc). PuTTY talks to UART0 over the USB cable at 115200 baud, as in Experiment 10.

**The game**

- **Three ships:** one 3 cells long and two 2 cells long, each placed across or down at random, inside the grid, never on top of each other. A new layout every game.
- **A shot** is a row letter A–F and a column 1–6, typed in PuTTY and sent with Enter: `C4` or `c4`. Characters are echoed as you type, and Backspace works.
- **The answer:** `miss`, `hit`, or `hit and sunk!` with the number of ships left, then the grid and the shots left. In the grid, `.` is a cell not shot yet, `o` a miss and `X` a hit.
- **Mistakes cost nothing:** anything that isn't a valid cell prints `type a shot like C4`, and a cell you already shot prints `already shot there`. Neither uses a shot.
- **The end:** sink all three and the board prints `you win!` and blinks the RGB LED green. Run out of shots and it prints `out of shots`, shows the full grid with the ships as `#`, and blinks red. Shots typed after the end are ignored.

**The board**

- **The four LEDs** show the shots left in binary, PD0 the lowest bit.
- **The RGB LED** flashes **red** for 300 ms on a hit and **blue** on a miss.
- **SW1** starts a new game: a new layout, the shot count read from the knob, the empty grid printed.
- **SW2** prints the grid with the ships revealed (and ends the game, so it can't be used to cheat).
- **The knob** sets the shots for the next game, from **10** to **15** (15 is the most four LEDs can show).
- UART, timer, ADC and button interrupts, debounced buttons, an empty main loop.

## Starter code

The structure of the past final exams: one function per job, each with a comment on what it's for, empty for you to fill in. All the work happens in the handlers; the main loop stays empty. Add `uart.c` and `uart.h` from Experiment 10 to the project, and add variables, states and functions as you need them.

<<< @/snippets/training/battleship.c{c}

## Stretch goals

- **Bigger fleet:** an 8×8 grid (rows A–H) with ships of 4, 3, 3 and 2.
- **No touching:** ships may not touch each other, even at a corner.
- **Hints:** after a miss, the board prints how far the nearest unhit ship cell is (`nearest ship: 2`), counted in steps across and down.
- **Two players:** the board keeps two grids, and the players take turns, one on each button to confirm the shot.

::: details Hints
- **Build it in order.** First print a fixed grid; then shoot at it with a hard-coded layout; then the random layout; then the LEDs, timers, buttons and the knob.
- **The UART receive interrupt** is three lines on top of `UART0_Init()`: `UART0->IM |= (1 << 4);` (RXIM), `NVIC_EnableIRQ(UART0_IRQn);`, and in `UART0_Handler`, read `UART0->DR` and clear with `UART0->ICR = (1 << 4);`. Enter arrives as `'\r'`, Backspace as `0x08` or `0x7F`.
- **Reading the shot:** a valid line is exactly two characters. Lowercase the letter (`ch | 0x20`, as in Experiment 3), then `row = ch - 'a'` and `col = digit - '1'`, and check both are 0–5.
- **Random numbers:** `rand()` from `<stdlib.h>` gives the same layout after every reset unless you seed it. Seed it once with `srand(TIMER1->TAV)` (or a free-running counter) at the first SW1 press: the moment a person presses is random enough.
- **Placing a ship:** pick across or down, then a start cell that keeps the whole ship inside the grid. Check every cell it would cover is free; if one isn't, pick again. Store the ship's number (1–3) in its cells, so a hit tells you which ship it was.
- **Sunk:** count the hits per ship. A ship is sunk when its count reaches its `LENGTH`.
- **Printing from a handler:** the grid is about 120 characters, around 10 ms at 115200 baud. That's fine here, because nothing else needs a faster answer. Build each row in a small `char` array and send it with `UART0_WriteString()`.
- **The shots on the LEDs:** `GPIOD->DATA = (GPIOD->DATA & ~0x0F) | shots_left;` changes PD0–PD3 and nothing else.
:::

<Checklist id="training-battleship" title="Checklist">

- Does a shot like `C4` print hit or miss and redraw the grid, and do the LEDs count down?
- Does each new game put the ships somewhere else, never overlapping and never off the grid?
- Does sinking a ship say so, with the number left, and does sinking all three win?
- Do bad input and repeated cells cost no shots?
- Does the knob change the number of shots, and does SW2 reveal the ships?

</Checklist>
