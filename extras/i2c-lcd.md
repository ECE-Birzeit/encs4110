---
title: "Inter-Integrated Circuit (I2C) and Character LCD"
description: "Drive an HD44780 16x2 character LCD over two wires: configure the TM4C123's I2C module as a master, talk to the LCD's PCF8574 backpack, and show a button counter on the LCD."
outline: deep
lastUpdated: true
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=997"
short: "I2C LCD"
order: 2
manual: "/extras/encs4110_i2c-lcd.pdf"
---

# Inter-Integrated Circuit (I2C) and Character LCD

This experiment drives a 16x2 character LCD, the HD44780 kind found on countless devices, over just two signal wires. A small **PCF8574 backpack** soldered to the LCD turns bytes sent over **I2C** into the levels on the LCD's pins, so the LaunchPad needs only SCL, SDA, power, and ground: four jumper wires instead of eleven. You'll learn how I2C works, set up the TM4C123's I2C module as a master, and use an LCD driver built on top of it to show text and a counter. I2C is also how most sensors, real-time clocks, and small displays connect.

## Objectives

- Describe how I2C works: two shared wires, open-drain outputs with pull-ups, addresses, START, STOP, and ACK.
- Set up the TM4C123's I2C0 module as a master and send a byte, checking that the device answered.
- Explain how the PCF8574 backpack drives an HD44780 LCD in 4-bit mode, and why each character takes six I2C bytes.
- Start the LCD and print text and numbers at a chosen row and column.
- Show a value changed by the buttons on the LCD: the interrupt handler changes it and sets a flag, `main` redraws it.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in the [I2C LCD theory (PDF)](/extras/encs4110_i2c-lcd.pdf).

- **I2C** is two shared wires, **SCL** (clock) and **SDA** (data), both open drain with pull-ups, so any device can pull them low. The master starts every transfer.
- **One transfer:** START, the 7-bit **address** and a write bit, an **ACK** from the device, the data byte, another ACK, STOP. No ACK means nothing answered at that address.
- **The PCF8574 backpack** (address `0x27`) turns each byte it receives into levels on 8 pins: P0 = RS, P1 = RW, P2 = EN, P3 = backlight, P4 to P7 = the LCD's D4 to D7. One LCD nibble takes three bytes (EN low, high, low), so one character takes six.
- **I2C0** is on PB2 (SCL) and PB3 (SDA). **Setup:** clocks (`RCGCI2C` bit 0, `RCGCGPIO` bit 1); `AFSEL` = 1 and `PCTL` = 3 for both pins; `ODR` = 1 for **SDA only**; `DEN` = 1; `MCR = (1 << 4)` (master); `MTPR = 24` for 100 kHz at 50 MHz.
- **Sending a byte:** address in `MSA` (shifted left by 1, bit 0 = 0 to write), data in `MDR`, then `MCS = 0x07` (START, RUN, STOP). Wait while `MCS` bit 0 (`BUSY`) is 1, then check bit 1 (`ERROR`).
- **The LCD** is Experiment 8's HD44780: start-up with `0x3` three times and `0x2`, then `0x28`, `0x0C`, `0x06`, `0x01`; line 1 at `0x80 + column`, line 2 at `0xC0 + column`.
:::

## Examples

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, choosing **C**, and make sure its blinking-LED test works. Each example is a new `main.c`. `SystemInit` sets the clock to 50 MHz before `main` runs.
:::

Connect the backpack's four pins to the LaunchPad:

| Backpack | LaunchPad | Signal |
| --- | --- | --- |
| `GND` | **GND** | |
| `VCC` | **VBUS** | 5 V for the LCD and the pull-ups |
| `SDA` | **PB3** | I2C0SDA |
| `SCL` | **PB2** | I2C0SCL |

The backlight lights up as soon as the LaunchPad has power, and line 1 shows a row of solid boxes: the LCD has power but hasn't been started. No boxes at all? Turn the blue contrast trimmer on the back of the backpack.

### Example 1: Talking to the backpack

Before driving the LCD, check that I2C works: the program blinks the backlight by sending one byte at a time to the backpack. If the backpack doesn't answer, the red LED comes on.

::: code-group
<<< @/snippets/extras/i2c-lcd/ex1.c{c} [main.c]
<<< @/snippets/extras/i2c-lcd/ex1_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: A millisecond clock**

```c
volatile uint32_t ms;                               // Milliseconds since reset, counted by SysTick

void SysTick_Handler(void)
{
	ms++;
}

void delay_ms(uint32_t n)                           // Never call it from an interrupt handler
{
	uint32_t start = ms;
	while (ms - start < n);
}
```

Once `main` starts SysTick with an interrupt every millisecond, `ms` counts up by itself. `delay_ms(n)` notes `ms` and waits until it has moved on by `n`. See [Non-blocking timing](/notes/non-blocking-timing) for more on this clock.

**Step 2: Set up I2C0**

```c
SYSCTL->RCGCI2C  |= (1 << 0);                   // Clock to I2C0
SYSCTL->RCGCGPIO |= (1 << 1);                   // Clock to Port B
while ((SYSCTL->PRGPIO & (1 << 1)) == 0);       // Wait until both are ready
while ((SYSCTL->PRI2C  & (1 << 0)) == 0);

GPIOB->AFSEL |= (1 << 2) | (1 << 3);            // PB2 (SCL) and PB3 (SDA): a peripheral...
GPIOB->PCTL   = (GPIOB->PCTL & ~(0xFF << 8)) | (0x33 << 8);   // ...I2C0: 3 in both pins' fields
GPIOB->ODR   |= (1 << 3);                       // SDA open drain (not SCL)
GPIOB->DEN   |= (1 << 2) | (1 << 3);

I2C0->MCR  = (1 << 4);                          // MFE: I2C0 is a master
I2C0->MTPR = 24;                                // SCL at 100 kHz: 50 MHz / (20 * 100 kHz) - 1
```

After the clocks, PB2 and PB3 are handed to a peripheral (`AFSEL`), and 3 in both `PCTL` fields (bits 15:8) picks I2C0. `ODR` makes **SDA** open drain; SCL must not be. `MCR = (1 << 4)` makes I2C0 a master, and `MTPR = 24` sets SCL to 100 kHz.

**Step 3: Send one byte**

```c
I2C0->MSA = addr << 1;                          // Address in bits 7:1; bit 0 = 0: write
I2C0->MDR = data;
I2C0->MCS = (1 << 2) | (1 << 1) | (1 << 0);     // STOP, START, RUN: START, address, data, STOP

while ((I2C0->MCS & (1 << 0)) == 0);            // BUSY rises a few cycles after the write...
while (I2C0->MCS & (1 << 0));                   // ...and falls when the byte is done

return (I2C0->MCS & (1 << 1)) ? -1 : 0;         // ERROR: the device didn't answer
```

`MSA` gets the address shifted left by one, with bit 0 = 0 for a write, and `MDR` the byte. Writing STOP, START and RUN to `MCS` makes the module do the whole transfer by itself. `BUSY` takes a few cycles to rise, so the function waits for it to rise and then to fall. Then `ERROR` says whether the device answered: 0 for an ACK, −1 for none.

**Step 4: Blink the backlight**

```c
while (1)
{
	if (I2C0_Write(0x27, (1 << 3)) != 0)        // Backpack pin P3 high: backlight on
		GPIOF->DATA |= (1 << 1);                // No answer at 0x27: red LED on
	delay_ms(500);

	I2C0_Write(0x27, 0);                        // All pins low: backlight off
	delay_ms(500);
}
```

`(1 << 3)` sets the backpack's P3, the backlight, and `0` clears all eight pins. If the first write gets no ACK, the red LED comes on: check the wiring and the address.
:::

### Example 2: Text and a counter on the LCD

Line 1 shows **ENCS4110 Lab** and line 2 counts up twice a second. The I2C functions are Example 1's; the LCD functions sit on top of them, and only the lowest one knows about I2C.

::: code-group
<<< @/snippets/extras/i2c-lcd/ex2.c{c} [main.c]
<<< @/snippets/extras/i2c-lcd/ex2_defines.c{c} [main_defines.c]
:::

::: details Code explanation
**Step 1: One nibble, three bytes**

```c
void LCD_SendNibble(uint8_t nibble, uint8_t rs)
{
	uint8_t out = (nibble << 4) | rs | (1 << 3);    // Backlight (P3) stays on in every byte

	I2C0_Write(0x27, out);                          // Data and RS settle, EN low
	I2C0_Write(0x27, out | (1 << 2));               // EN (P2) high
	I2C0_Write(0x27, out);                          // EN low: the LCD latches the nibble
}
```

The nibble goes in bits 7:4 (the LCD's D4 to D7), with RS in bit 0 and the backlight bit 3 in every byte: the PCF8574 shows the whole last byte, so a byte without bit 3 would switch the backlight off. The byte goes three times: EN low, EN high (bit 2), EN low. The LCD reads the nibble when EN falls.

**Step 2: Commands and characters**

```c
void LCD_Command(uint8_t cmd)
{
	LCD_SendNibble(cmd >> 4,   0);                  // Upper nibble, RS = 0
	LCD_SendNibble(cmd & 0x0F, 0);                  // Lower nibble
	if (cmd <= 0x02)                                // Clear and Home take 1.6 ms
		delay_ms(2);
}

void LCD_Data(uint8_t ch)
{
	LCD_SendNibble(ch >> 4,   (1 << 0));            // Upper nibble, RS (P0) = 1
	LCD_SendNibble(ch & 0x0F, (1 << 0));            // Lower nibble
}
```

A byte is two nibbles, the upper one first (`>> 4`, then `& 0x0F`). Commands go with RS = 0 and characters with RS = 1. Clear and Home take 1.6 ms, so `LCD_Command` waits after them; everything else is slower than the LCD already, because one nibble is three I2C bytes, about 0.6 ms.

**Step 3: Start the LCD**

```c
void LCD_Init(void)
{
	delay_ms(50);                                   // Let the LCD power up

	LCD_SendNibble(0x03, 0);                        // Three 0x3s...
	delay_ms(5);
	LCD_SendNibble(0x03, 0);
	delay_ms(1);
	LCD_SendNibble(0x03, 0);
	delay_ms(1);
	LCD_SendNibble(0x02, 0);                        // ...then 0x2: 4-bit mode
	delay_ms(1);

	LCD_Command(0x28);                              // 4-bit, 2 lines, 5x8 dots
	LCD_Command(0x0C);                              // Display on, cursor off
	LCD_Command(0x06);                              // Cursor moves right
	LCD_Command(0x01);                              // Clear
}
```

The HD44780 start-up from Experiment 8: wait for power-up, three `0x3` nibbles and a `0x2` to reach 4-bit mode, then 2 lines, display on, cursor moving right, and clear.

**Step 4: Cursor, text, and numbers**

```c
void LCD_SetCursor(uint8_t row, uint8_t col)
{
	LCD_Command((row == 0 ? 0x80 : 0xC0) + col);
}

void LCD_Print(const char *str)
{
	while (*str)
		LCD_Data(*str++);
}

void LCD_PrintNumber(uint32_t n)
{
	char digits[10];
	int  i = 0;

	do {                                            // Collect the digits, last one first
		digits[i++] = '0' + n % 10;
		n /= 10;
	} while (n > 0);

	while (i > 0)                                   // Send them first one first
		LCD_Data(digits[--i]);
}
```

`LCD_SetCursor` is the DDRAM address command, and `LCD_Print` sends characters until the string's `'\0'`. `LCD_PrintNumber` collects the digits from the last one (`n % 10`, then `n /= 10`) and sends them in reverse, so the first digit comes out first.

**Step 5: `main`**

```c
SysTick_Config(SystemCoreClock / 1000);         // SysTick every 1 ms: the clock for delay_ms()
I2C0_Init();

if (I2C0_Write(0x27, (1 << 3)) != 0)            // Backlight on. No answer: nothing at 0x27
{
	GPIOF->DATA |= (1 << 1);
	while (1);                                  // Stop here: check the wiring and the address
}

LCD_Init();
LCD_SetCursor(0, 0);
LCD_Print("ENCS4110 Lab");
LCD_SetCursor(1, 0);
LCD_Print("Count: ");

while (1)
{
	LCD_SetCursor(1, 7);                        // Just after "Count: "
	LCD_PrintNumber(count++);
	delay_ms(500);
}
```

SysTick must start before the first `delay_ms`, which is in `LCD_Init`. One byte with the backlight bit checks the bus first: no ACK means an I2C problem, so the red LED comes on and the program stops. Then the LCD is started, both lines are printed, and only the number is rewritten every 500 ms.
:::

<Checklist id="examples" title="Examples checklist">

- Example 1: does the backlight blink once a second, with no red LED?
- Example 1: with the address changed to `0x26`, does the red LED come on? (Put it back to `0x27`.)
- Example 2: does line 1 show **ENCS4110 Lab**, and line 2 **Count:** going up twice a second?
- Can you say how many I2C bytes one character takes, and why?

</Checklist>

::: details Common problems
| Symptom | Cause and fix |
| --- | --- |
| Red LED on | The backpack didn't ACK. Check SDA on **PB3** and SCL on **PB2** (not swapped), `VCC` on VBUS, and that `PCTL` is 3. Some backpacks are at `0x3F`. |
| Program hangs in `I2C0_Write` | The module isn't running the bus: `RCGCI2C` or `MCR` is missing, or `AFSEL` isn't set for PB2 and PB3. |
| Backlight on, but boxes stay on line 1 | The bytes arrive, but the start-up didn't reach the LCD. Check `LCD_SendNibble` puts the nibble in bits 7:4 and pulses EN. |
| Display blank, no boxes, no text | Contrast: turn the blue trimmer on the back of the backpack while the program runs. |
| Program hangs in `delay_ms` | `ms` isn't counting: `SysTick_Config` is missing, or `delay_ms` was called from inside an interrupt handler. |
| Backlight goes off when text is printed | Bit 3 is missing from the byte in `LCD_SendNibble`. |
:::

## Task

Build a **voltmeter** on the LCD. The potentiometer from [Experiment 9](/experiments/exp9-adc) feeds PE3 (AIN0), and the LCD shows its voltage, updated about five times a second:

```text
V = 2.47 V
############
```

- **Line 1** shows the voltage with two decimals, from 0.00 to 3.30 V.
- **Line 2** is a bar graph: one `#` per 1/16 of full scale, so 0 V is an empty line and 3.3 V a full one.
- **SW1** switches line 1 between the voltage and the raw ADC value (`ADC = 3071`).
- **SW2** holds the display: while held, the reading on the screen stops changing, and `HOLD` appears at the end of line 1. Pressing SW2 again releases it.
- Each press counts exactly once.

::: details Hints
- The ADC setup is Experiment 9's Example 1: sequencer 3, software trigger, a reading each time the main loop asks.
- Work in millivolts with integers: `mv = adc * 3300 / 4095`. Then the volts are `mv / 1000` and the two decimals `(mv % 1000) / 10`. Print a leading zero for 0 to 9 hundredths.
- The bar length is `adc * 16 / 4096`. Print that many `#`, then spaces up to column 16, so a shorter bar overwrites a longer one.
- The buttons only change flags (`show_raw`, `hold`). The main loop reads the ADC and redraws: LCD functions use `delay_ms`, which never ends inside an interrupt handler ([Interrupts done right](/notes/interrupts)). Debounce as in [Debouncing with SysTick](/notes/debouncing).
- Redraw only when something changed, and at most every 200 ms: a full line takes about 20 ms over I2C.
:::

<Checklist id="task" title="Task checklist">

- Does line 1 follow the knob from 0.00 to 3.30 V, and line 2 fill as you turn it up?
- Does SW1 switch between volts and the raw value, and back?
- Does SW2 freeze the reading and show `HOLD`, and release it on the next press?
- When the bar gets shorter, are the old `#` characters cleared?

</Checklist>
