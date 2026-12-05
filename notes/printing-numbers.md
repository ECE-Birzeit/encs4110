---
title: "Printing Numbers"
short: "Printing numbers"
group: "Programming patterns"
order: 6
description: "Show numbers on the LCD and over UART: snprintf formats, fixed-width fields that don't leave old digits behind, decimals without floats, and converting digits by hand."
outline: deep
---

# Printing Numbers

The LCD and the UART only understand **characters**. `LCD_Print(25)` doesn't print "25": the number has to become the text `"25"` first, the characters `'2'`, `'5'` and an end marker `'\0'`. This page is how to do that, with the `LCD_Print` from [Experiment 8](/experiments/exp8-lcd) and the `UART0_WriteString` from [Experiment 10](/experiments/exp10-uart).

## One digit: add `'0'`

The digit characters `'0'` to `'9'` are consecutive codes (`0x30` to `0x39`), so a single digit becomes its character by adding `'0'`:

```c
uint8_t d = 7;
LCD_Data('0' + d);                      // Prints 7
```

And back: `key - '0'` turns the character `'7'` typed in PuTTY into the number 7.

## Any number: `snprintf`

`snprintf` from `<stdio.h>` writes text into a `char` array, the same way `printf` would print it:

```c
#include <stdio.h>

char buf[17];                                   // One LCD line: 16 characters + '\0'
snprintf(buf, sizeof buf, "ADC=%u", raw);       // "ADC=2048"
LCD_SetCursor(0, 0);
LCD_Print(buf);
```

- **`sizeof buf`** tells `snprintf` how big the array is, so a long number is cut off instead of overwriting memory. Always use `snprintf`, not `sprintf`.
- The array needs one extra byte for the `'\0'`: 16 characters on a 16x2 line means `char buf[17]`.
- Over UART it's the same, with `"\r\n"` at the end to start a new line in PuTTY: `snprintf(buf, sizeof buf, "T=%d\r\n", t); UART0_WriteString(buf);`.

| Format | For | Value | Prints |
| --- | --- | --- | --- |
| `%d` | signed (`int`, `int32_t`) | `-42` | `-42` |
| `%u` | unsigned (`uint32_t`, ...) | `4095` | `4095` |
| `%4u` | right-aligned in 4 characters | `7` | `   7` |
| `%-4u` | left-aligned in 4 characters | `7` | `7   ` |
| `%04u` | 4 digits with leading zeros | `7` | `0007` |
| `%X` | hex, capitals | `255` | `FF` |
| `%08X` | a 32-bit register in hex | `0x2A` | `0000002A` |
| `%c` | one character | `'A'` | `A` |
| `%s` | a string | `"ON"` | `ON` |
| `%%` | a `%` sign | | `%` |

## Old digits left behind

The LCD only changes the characters you write. Print `100`, then `99` in the same place, and the screen shows `990`: the last `0` is still there from before.

```c
snprintf(buf, sizeof buf, "ADC=%u", raw);       // Wrong: 4095 then 12 shows "ADC=1295"
snprintf(buf, sizeof buf, "ADC=%4u", raw);      // Right: always 4 characters, "ADC=  12"
```

Give every number a **fixed width**, as wide as its largest value (4 for a 12-bit ADC reading, 5 for a 16-bit value). Clearing the screen with `LCD_Clear()` before every update also works, but it flickers and is slow.

## Times: leading zeros

```c
uint32_t s = seconds;
snprintf(buf, sizeof buf, "%02u:%02u", s / 60, s % 60);    // 125 s gives "02:05"
```

`/` gives the whole minutes and `%` the seconds left over. `%02u` keeps it two digits, so 5 seconds is `05`, not `5`.

## Decimals without `float`

`%f` works, but it pulls the floating-point library and a much bigger `printf` into the program, and MDK-Lite stops at 32 KB of code. The trick is to **count in smaller units** so everything stays a whole number: millivolts instead of volts, tenths of a degree instead of degrees. This is called **fixed point**.

### Volts from the ADC

The ADC gives 0 to 4095 for 0 to 3.3 V, so the voltage in millivolts is `raw * 3300 / 4095`:

```c
uint32_t mv = raw * 3300 / 4095;                         // 2048 gives 1650
snprintf(buf, sizeof buf, "%u.%03u V", mv / 1000, mv % 1000);   // "1.650 V"
```

- `mv / 1000` is the whole volts, `mv % 1000` the millivolts after the point.
- `%03u` matters: 1050 mV must print `1.050`, not `1.50`.
- **Multiply first, then divide.** `raw / 4095 * 3300` is 0 for every reading below 4095. `4095 * 3300` is about 13.5 million, far below the `uint32_t` limit of about 4.3 billion, so there's no overflow.

### One decimal place

```c
uint32_t dv = raw * 33 / 4095;                           // Tenths of a volt: 3.3 V is 33
snprintf(buf, sizeof buf, "%u.%u V", dv / 10, dv % 10);  // 2048 gives "1.6 V"
```

Pick the unit for the number of decimals you want: units of 0.1 for one decimal (`%u.%u`), 0.01 for two (`%u.%02u`), 0.001 for three (`%u.%03u`).

### Negative values

For a value that can be negative, print the sign yourself, then work with the size:

```c
int32_t t = -5;                                          // -0.5 degrees, in tenths
snprintf(buf, sizeof buf, "%s%d.%d C", t < 0 ? "-" : "",
         (t < 0 ? -t : t) / 10, (t < 0 ? -t : t) % 10);  // "-0.5 C"
```

Using `t / 10` and `t % 10` directly prints `0.-5` or loses the sign, because `-5 / 10` is `0`.

### Rounding

Integer division always rounds down: 4094 gives 3299 mV. To round to the nearest instead, add half the divisor before dividing:

```c
uint32_t mv = (raw * 3300 + 4095 / 2) / 4095;
```

## Converting by hand

If you can't use `snprintf` (or want to see how it works), peel off the digits with `% 10` and `/ 10`. They come out last digit first, so fill the array from the end:

```c
// Writes n as text into buf (at least 11 bytes) and returns a pointer to the first digit.
char *uint_to_str(uint32_t n, char *buf)
{
	char *p = buf + 10;
	*p = '\0';                          // The end marker goes last
	do
	{
		p--;
		*p = '0' + (n % 10);            // Last digit
		n = n / 10;                     // Drop it
	} while (n != 0);
	return p;
}

char tmp[11];
LCD_Print(uint_to_str(1234, tmp));      // "1234"
```

The `do ... while` matters: for `n = 0` it still writes one digit, `"0"`.

## Common mistakes

::: details The array is too small
`char buf[16]` for a 16-character LCD line leaves no room for the `'\0'`. With `snprintf` the last character is cut off; with `sprintf` the next variable in memory is overwritten. One more than the longest text, always.
:::

::: details `%d` for an unsigned value, or `%u` for a negative one
`%d` with `4000000000` prints a negative number; `%u` with `-1` prints `4294967295`. Match the format to the variable's type.
:::

::: details Overflow in fixed point
`raw * 3300 * 1000` for microvolts is about 13.5 billion: more than a `uint32_t` holds, so it wraps around to garbage. Check the biggest value before choosing the unit, or use `uint64_t`.
:::

::: details Printing a char array that has no end marker
`LCD_Print` keeps printing until it finds a `'\0'`. A `char` array filled by hand without one prints your text followed by whatever comes after it in memory.
:::
