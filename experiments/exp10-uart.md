---
title: "Universal Asynchronous Receiver-Transmitter (UART)"
description: "This experiment introduces serial communication using the TM4C123’s UART modules."
outline: deep
lastUpdated: true
short: "UART"
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.10"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=893"
part: "Part 2: TM4C123 LaunchPad"
---

# Universal Asynchronous Receiver-Transmitter (UART)

This experiment introduces serial communication using the TM4C123’s UART modules. You will configure UART0 for 115200 baud operation on pins PA0 (RX) and PA1 (TX), implement character and string transmission functions, and create an echo server that receives data from a PC terminal and echoes it back. By the end of this lab, you will understand how asynchronous serial communication enables data exchange between embedded systems and external devices, forming the foundation for debugging, sensor interfacing, and wireless communication modules.

## Objectives

- Understand the principles of asynchronous serial communication including start bits, stop bits, and data frames.
- Configure UART baud rate using integer and fractional divisors for precise timing.
- Configure GPIO pins for UART alternate function using AFSEL, PCTL, and DEN registers.
- Implement basic UART transmission and reception functions in C.
- Send and receive strings via serial communication using polling methods.
- Interface with a PC terminal emulator for debugging and data visualization.
- Calculate and verify baud rate divisors for different system clock frequencies.
- Understand UART FIFO buffering and status flag operations.

## Background

::: tip What you need for the lab
The short version of the theory. The full background, with every register and its bits, is in [Chapter 10 of the lab manual (PDF)](/manual/encs4110_manual.pdf#nameddest=chapter.10).

- **A UART frame** is a start bit (0), 8 data bits (least significant first), and a stop bit (1): **8N1**. Both sides must use the same baud rate.
- **UART0** is on PA0 (RX) and PA1 (TX), wired to the LaunchPad's USB link: it shows up as a COM port on the PC, with no extra wiring.
- **Baud rate divisors** at 50 MHz:

$$
\text{BRD} = \frac{50{,}000{,}000}{16 \times \text{baud}}, \quad \text{IBRD} = \text{integer part}, \quad \text{FBRD} = \text{fraction} \times 64 + 0.5
$$

  For 115200: BRD = 27.127, so `IBRD` = 27 and `FBRD` = 8.
- **Setup, in order:** clocks (`RCGCUART` bit 0, `RCGCGPIO` bit 0); PA0 and PA1: `AFSEL` = 1, `PCTL` field = 1 (UART), `DEN` = 1; `UARTCTL = 0` (off); `IBRD`, `FBRD`; `LCRH = 0x70` (8 bits, FIFOs on); `CC = 0`; `CTL` = UARTEN, TXE, RXE (bits 0, 8, 9).
- **Sending:** wait while `FR` bit 5 (TXFF, transmit FIFO full) is 1, then write `DR`. **Receiving:** wait while `FR` bit 4 (RXFE, receive FIFO empty) is 1, then read `DR`.
:::

**Lab Notes for this experiment:** [UART receive buffer](/notes/uart-receive), [The C standard library](/notes/c-library), [Printing numbers](/notes/printing-numbers).

### Pre-lab quiz

Answer these before the lab. Everything you need is in the box above.

<PrelabQuiz id="exp10" title="Before the lab">

1. How many bits go on the wire for one byte in 8N1?
   - [ ] 8
   - [ ] 9
   - [x] 10
   - [ ] 11
   > A start bit (0), 8 data bits and a stop bit (1).

2. Which data bit is sent first, right after the start bit?
   - [x] The least significant bit
   - [ ] The most significant bit
   - [ ] The parity bit
   - [ ] It depends on the baud rate
   > UART sends bit 0 first and bit 7 last.

3. Why does UART0 need no extra wiring to talk to the PC?
   - [ ] It uses Wi-Fi
   - [x] PA0 and PA1 are wired to the LaunchPad's USB link, which shows up as a COM port
   - [ ] It shares pins with the LEDs
   - [ ] The PC reads `DR` directly over USB
   > PA0 is RX and PA1 is TX. The USB cable you program with also carries the serial data.

4. For 115200 baud at 50 MHz, what are `IBRD` and `FBRD`?
   - [x] 27 and 8
   - [ ] 27 and 127
   - [ ] 434 and 0
   - [ ] 115 and 2
   > BRD = 50,000,000 / (16 × 115200) = 27.127. `IBRD` = 27 and `FBRD` = 0.127 × 64 + 0.5 = 8.6, so 8.

5. Before writing a character to `DR`, you wait while:
   - [x] `FR` bit 5 (TXFF, transmit FIFO full) is 1
   - [ ] `FR` bit 4 (RXFE, receive FIFO empty) is 1
   - [ ] `DR` is 0
   - [ ] `CTL` bit 0 is 1
   > A full transmit FIFO has no room for another character.

6. When is there a received character to read from `DR`?
   - [ ] When TXFF is 1
   - [x] When RXFE (`FR` bit 4) is 0
   - [ ] When RXFE is 1
   - [ ] Any time
   > RXFE = 1 means the receive FIFO is empty, so you wait while it is 1.

7. The terminal on the PC shows random characters. What is the most likely cause?
   - [x] The terminal and the board use different baud rates
   - [ ] The stop bit is 1
   - [ ] UART0 is on Port A
   - [ ] The FIFOs are on
   > Both sides must use the same baud rate and frame. Check the COM port settings against `IBRD` and `FBRD`.

</PrelabQuiz>

## Example: UART Echo Server

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, and make sure its blinking-LED test works.
:::

::: code-group
<<< @/snippets/uart/main.c{c} [main.c]
<<< @/snippets/uart/uart.h{c} [uart.h]
<<< @/snippets/uart/uart.c{c} [uart.c]
:::

::: details Code explanation
**Step 1: What the program does (`main.c`)**

```c
char buff[MAX_STR_LEN];

UART0_Init();
UART0_WriteString("Hello World!\r\n");

while (1)
{
    UART0_ReadString(buff, MAX_STR_LEN);

    UART0_WriteString("Received: ");
    UART0_WriteString(buff);
    UART0_WriteString("\r\n");
}
```

After `UART0_Init()`, the board sends a greeting. Then it waits for a line, and sends it back after `Received: `. `\r\n` moves the terminal's cursor to the start of a new line.

**Step 2: Clocks and pins**

```c
SYSCTL->RCGCUART |= (1 << 0);
SYSCTL->RCGCGPIO |= (1 << 0);
while ((SYSCTL->PRUART & (1 << 0)) == 0);
while ((SYSCTL->PRGPIO & (1 << 0)) == 0);

GPIOA->AFSEL |= (1 << 0) | (1 << 1);
GPIOA->PCTL   = (GPIOA->PCTL & ~0xFF) | 0x11;
GPIOA->DEN   |= (1 << 0) | (1 << 1);
```

UART0 and Port A each need their clock (bit 0 of `RCGCUART` and of `RCGCGPIO`). `AFSEL` hands PA0 and PA1 to a peripheral, and `PCTL` picks which one: each pin has a 4-bit field, and 1 means UART0. `& ~0xFF` clears the two fields first, then `| 0x11` sets them.

**Step 3: Set up UART0**

```c
UART0->CTL  = 0;
UART0->IBRD = 27;
UART0->FBRD = 8;
UART0->LCRH = (0x3 << 5) | (1 << 4);
UART0->CC   = 0;
UART0->CTL  = (1 << 0) | (1 << 8) | (1 << 9);
```

The UART is off (`CTL = 0`) while it's set up. `IBRD = 27` and `FBRD = 8` give 115200 baud at 50 MHz: $50{,}000{,}000 / (16 \times 115{,}200) = 27.13$, and $0.13 \times 64 + 0.5 \approx 8$. `LCRH = 0x70` means 8 data bits (`0x3 << 5`) with the FIFOs on (`1 << 4`). `CC = 0` uses the system clock. Bits 0, 8 and 9 of `CTL` turn on the UART, the transmitter and the receiver.

**Step 4: Sending and receiving a character**

```c
void UART0_WriteChar(char c)
{
    while (UART0->FR & (1 << 5));
    UART0->DR = c;
}

void UART0_WriteString(char *str)
{
    while (*str)
        UART0_WriteChar(*str++);
}

char UART0_ReadChar(void)
{
    while (UART0->FR & (1 << 4));
    return (char)(UART0->DR & 0xFF);
}
```

Before sending, the `while` waits as long as bit 5 of `FR` (`TXFF`) says the transmit FIFO is full; writing `DR` sends the character. `UART0_WriteString()` sends characters until the `'\0'`. Before reading, the `while` waits as long as bit 4 of `FR` (`RXFE`) says nothing has arrived; `& 0xFF` keeps the character and drops the error bits.

**Step 5: Reading a line**

```c
void UART0_ReadString(char *buffer, int maxLen)
{
    int i = 0;
    char c;

    while (i < maxLen - 1)
    {
        c = UART0_ReadChar();
        if (c == '\r' || c == '\n')
            break;
        buffer[i++] = c;
    }
    buffer[i] = '\0';
}
```

Characters are stored until Enter (`'\r'` or `'\n'`) or until the buffer is one short of full. The `'\0'` at the end makes it a C string that `UART0_WriteString()` can send back.
:::

To communicate with the microcontroller, use a terminal program on your PC such as [PuTTY](https://www.chiark.greenend.org.uk/~sgtatham/putty/latest.html) to send and receive data over the serial port. Make sure the baud rate and other parameters match the configuration in your code. The following image shows how to set up the serial connection in PuTTY:

![PuTTY serial configuration](/putty.png)

Replace the `COM` port with the one assigned to your TM4C123G LaunchPad. You can find it in Device Manager under Ports (COM & LPT). The baud rate must match the one set in your code (e.g., 115200).

<Checklist id="examples" title="Example checklist">

- Did you open PuTTY on your board's COM port at 115200 baud?
- Did "Hello World!" appear when the board started?
- When you typed a line and pressed Enter, did it come back after "Received: "?
- Can you work out the divisors for 115200 baud at 50 MHz, `IBRD` = 27 and `FBRD` = 8?
- Can you say what you'd see if PuTTY and the board used different baud rates?

</Checklist>

## Lab work
### Lab work 1: Keyboard-Controlled LEDs

Control the RGB LED from the keyboard, and have the board report button presses back to PuTTY.

**Requirements:**
- Start from the echo example: keep `UART0_Init()` and the driver in `uart.c`.
- In the main loop, read **one character** with `UART0_ReadChar()`:
  - `r`, `g` or `b` toggles the red, green or blue LED, and the board replies with the new state, for example `Red ON` or `Red OFF`, followed by `"\r\n"`.
  - Any other key gets the reply `Use r, g or b`.
- SW1 (PF4) is interrupt-driven, as in [Experiment 6](./exp6-gpio-interrupts). Each press sends `SW1 pressed` to PuTTY from `GPIOF_Handler`.

::: details Hint
`UART0_ReadChar()` waits for a key, so the main loop can't check the button as well: that's why SW1 needs its interrupt. The main loop:
```c
char c = UART0_ReadChar();

switch (c)
{
	case 'r':
		GPIOF->DATA ^= (1 << 1);                        // Toggle red
		UART0_WriteString((GPIOF->DATA & (1 << 1)) ? "Red ON\r\n" : "Red OFF\r\n");
		break;
	// 'g' (PF3) and 'b' (PF2) the same way
	default:
		UART0_WriteString("Use r, g or b\r\n");
}
```
In `GPIOF_Handler`: clear the flag with `GPIOF->ICR = (1 << 4);`, then `UART0_WriteString("SW1 pressed\r\n");`.
:::

### Lab work 2: A Password Lock

Turn the board into a lock that opens only for the right password typed in PuTTY:

```
Password: ****
Wrong password, 2 tries left
Password: ******
Access granted
```

**Requirements:**
- Pick a password and keep it in the program: `const char password[] = "tiva42";`.
- The board sends `Password: ` and reads a line. While you type, it echoes a `*` for every character, so the password never shows on screen. Enter ends the line.
- **Right password:** send `Access granted`, turn the **green** LED on for 3 seconds, then ask again.
- **Wrong password:** send `Wrong password, N tries left`, and flash the **red** LED.
- **After 3 wrong passwords in a row:** send `Locked for 10 s`, keep the red LED on, and ignore anything typed for 10 seconds. Then the tries start again from 3.

::: details Hint: reading with stars
`UART0_ReadString()` doesn't echo anything, so write a version that sends a `*` for each character it stores:
```c
void ReadPassword(char *buf, int maxLen)
{
	int i = 0;
	char c;

	while (i < maxLen - 1)
	{
		c = UART0_ReadChar();
		if (c == '\r' || c == '\n')                 // Enter: done
			break;
		buf[i++] = c;
		UART0_WriteChar('*');                       // Show a star, not the character
	}
	buf[i] = '\0';
	UART0_WriteString("\r\n");
}
```
:::

::: details Hint: checking it
Compare the strings with `strcmp` from `<string.h>`, never with `==` (see [The C Standard Library](/notes/c-library#strcmp-and-strncmp-are-two-strings-equal)):
```c
if (strcmp(typed, password) == 0)
{
	UART0_WriteString("Access granted\r\n");
	tries = 3;
	// green on, wait 3 s, green off
}
else
{
	tries--;
	// "Wrong password, N tries left", or the 10 s lock when tries reaches 0
}
```
To print the number of tries, use `snprintf` (see [Printing Numbers](/notes/printing-numbers)). For the 3 s and 10 s waits, a delay function is fine here: nothing else has to run meanwhile. Characters typed during the lock pile up in the receive FIFO; throw them away afterwards with `while ((UART0->FR & (1 << 4)) == 0) (void)UART0->DR;`.
:::

<Checklist id="labwork" title="Lab work checklist">

- Lab work 1: do `r`, `g` and `b` each toggle their LED, with a reply that matches the LED?
- Does any other key get `Use r, g or b`?
- Does each SW1 press print `SW1 pressed`, even while the board is waiting for a key?
- Lab work 2: does typing show only stars, and does the right password give `Access granted` and 3 s of green?
- Does a wrong password report the tries left, counting down from 2?
- After 3 wrong passwords, is the lock 10 s long, and is what you type meanwhile ignored?

</Checklist>
