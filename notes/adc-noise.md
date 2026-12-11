---
title: "Noisy ADC Readings"
short: "Noisy ADC readings"
group: "Peripherals"
order: 3
description: "Why ADC readings jump around and four ways to steady them: hardware averaging with ADCSAC, averaging in software, a running filter, and hysteresis so LEDs and levels don't flicker at a threshold."
outline: deep
---

# Noisy ADC Readings

Leave the potentiometer alone and the ADC still doesn't give the same number twice: 2047, 2051, 2044, 2049... A few counts of noise is normal for a 12-bit ADC on a breadboard: one count is only 0.8 mV. It becomes a problem when the value drives something you can see:

- a number on the LCD whose last digit never stops changing,
- a blink speed that jitters,
- an LED that flickers when the reading sits right on a threshold.

Each fix below targets one of these. Most programs need one or two of them, not all four.

| Symptom | Fix |
| --- | --- |
| The reading jumps a few counts | [Hardware averaging](#hardware-averaging-adcsac), free |
| Still jumpy, or you want it smoother | [Average in software](#average-in-software) or [a running filter](#a-running-filter) |
| An LED or level flickers at a threshold | [Hysteresis](#hysteresis-for-thresholds) |
| The display changes on every tiny move | [A dead band](#a-dead-band-for-displays) |

## First, the wiring

Before filtering, rule out the hardware:

- The potentiometer's two ends go to **3.3 V** and **GND**, the wiper to the pin. Never 5 V: the ADC reads up to 3.3 V, and 5 V on the pin can damage it.
- Short wires, and the pot's GND on the same GND rail as the board.
- The pin set up as analog: `AFSEL = 1`, `DEN = 0`, `AMSEL = 1`. With `DEN` still 1, the digital input stage adds noise.

## Hardware averaging: `ADCSAC`

The ADC can average several samples by itself before putting one result in the FIFO. One line in the init, no change anywhere else:

```c
ADC0->ACTSS &= ~(1 << 3);                       // Sequencer 3 off while configuring
ADC0->SAC    = 0x4;                             // AVG = 4: average 2^4 = 16 samples
...
ADC0->ACTSS |= (1 << 3);                        // Sequencer 3 on
```

[ADCSAC (p. 847)](/datasheets/tm4c123gh6pm.pdf#page=847) has one field, `AVG` in bits 2:0: the result is the average of 2<sup>AVG</sup> samples.

| `AVG` | Samples averaged |
| --- | --- |
| 0 | 1 (off, the reset value) |
| 2 | 4 |
| 4 | 16 |
| 6 | 64, the most |
| 7 | Don't: the datasheet says the results are unpredictable |

The cost: each result takes 2<sup>AVG</sup> times as long. At 64 samples the ADC still gives thousands of results a second, far more than a person turning a knob needs.

## Average in software

When you start each conversion yourself (polling), take several and average them:

```c
uint32_t ADC_ReadAverage(void)
{
	uint32_t sum = 0;

	for (int i = 0; i < 16; i++)
	{
		ADC0->PSSI = (1 << 3);                  // Start a conversion
		while ((ADC0->RIS & (1 << 3)) == 0);    // Wait for it
		sum += ADC0->SSFIFO3 & 0xFFF;
		ADC0->ISC = (1 << 3);                   // Clear the flag
	}
	return sum / 16;
}
```

- Add first, divide once at the end. Dividing every sample by 16 first throws away the low bits.
- `sum` is `uint32_t`: 16 × 4095 = 65,520 just fits in 16 bits, but 64 samples wouldn't.
- Use a power of 2 (8, 16, 32): the division becomes a shift.

## A running filter

With the ADC interrupt firing continuously, you can't stop to take 16 samples. Keep a running average instead: every new sample pulls the average a little towards itself.

### Moving average: the last N samples

```c
#define N  8

volatile uint32_t level;                        // The filtered reading, for main

void ADC0SS3_Handler(void)
{
	static uint16_t last[N];                    // The last 8 samples
	static uint32_t sum = 0;
	static uint32_t i = 0;

	uint32_t raw = ADC0->SSFIFO3 & 0xFFF;
	ADC0->ISC = (1 << 3);

	sum -= last[i];                             // Drop the oldest sample...
	last[i] = raw;                              // ...put the new one in its place...
	sum += raw;                                 // ...and add it
	i = (i + 1) % N;                            // Next slot, wrapping round
	level = sum / N;
}
```

`static` keeps the variables between calls. The sum is updated by one subtraction and one addition, so the handler stays short however big N is.

### Exponential filter: no array

```c
volatile uint32_t level;

void ADC0SS3_Handler(void)
{
	static uint32_t acc = 0;                    // 8 times the average

	uint32_t raw = ADC0->SSFIFO3 & 0xFFF;
	ADC0->ISC = (1 << 3);

	acc = acc - acc / 8 + raw;                  // Keep 7/8 of the old, add the new
	level = acc / 8;
}
```

Each sample moves the average 1/8 of the way towards it. A bigger divisor (16, 32) is smoother but slower to follow the knob. `acc` holds 8 × the average so that no fraction is lost: computing `avg += (raw - avg) / 8` directly gets stuck up to 7 counts away from the true value.

## Hysteresis for thresholds

Filtering makes noise smaller, but a reading that sits right on a threshold still crosses it back and forth, and the LED flickers. **Hysteresis** gives each threshold two values: to go **up** a level the reading must pass the threshold **plus** a margin, and to go back **down** it must drop below the threshold **minus** the margin. In between, the level stays where it was.

A level meter with four LEDs (as in the [level meter assignment](/training/level-meter)):

```c
#define MARGIN  40                              // About 30 mV each side

const uint32_t threshold[4] = { 820, 1638, 2457, 3277 };   // Level 1, 2, 3, 4 starts here

uint32_t Level_Update(uint32_t raw)
{
	static uint32_t level = 0;                  // 0 to 4 LEDs lit

	if (level < 4 && raw >= threshold[level] + MARGIN)
		level++;                                // Clearly above the next threshold: up
	else if (level > 0 && raw + MARGIN < threshold[level - 1])
		level--;                                // Clearly below this level's threshold: down

	return level;
}
```

- `raw + MARGIN < threshold` instead of `raw < threshold - MARGIN`: the same test, and it can't wrap below 0 with unsigned numbers.
- It moves one level per call. Called from a continuous ADC interrupt, it catches up in a few samples.
- Pick the margin a bit bigger than the noise you see in the Watch window.

## A dead band for displays

For a number on the LCD, update only when the reading has moved **more than** a few counts since the last time you showed it:

```c
#include <stdio.h>
#include <stdlib.h>

static uint32_t shown = 0;

if (abs((int)level - (int)shown) > 8)           // Ignore changes of 8 counts or less
{
	char buf[17];
	shown = level;
	snprintf(buf, sizeof buf, "ADC=%4u", shown);   // %4u: old digits overwritten
	LCD_SetCursor(0, 0);
	LCD_Print(buf);
}
```

The cast to `int` matters: see `abs` in [The C Standard Library](./c-library#abs).

## Common mistakes

::: details Filtering in `main` with a variable the handler changes
If the handler writes `raw` and `main` filters it, `main` may read the same sample twice or miss some. Filter inside the handler and hand `main` the result, declared `volatile` (see [Interrupts Done Right](./interrupts#volatile-for-shared-variables)).
:::

::: details Hysteresis written as two separate `if`s
Without the `else`, a big jump can move the level up and straight back down in the same call. Keep the `else if`.
:::

::: details Expecting a filter to fix a wiring fault
A floating wiper, a loose jumper or a pot on 5 V gives readings that jump by hundreds. No filter fixes that: check the wiring first.
:::
