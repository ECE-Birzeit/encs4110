---
title: "Universal Asynchronous Receiver-Transmitter (UART)"
description: "This experiment introduces serial communication using the TM4C123’s UART modules."
outline: deep
lastUpdated: true
short: "UART"
manual: "/manual/encs4110_manual.pdf#nameddest=chapter.10"
datasheet: "/datasheets/tm4c123gh6pm.pdf#page=893"
preview: "/preview/exp10-uart"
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

## Configuration Steps

::: info Setting up the project
This experiment runs on the TM4C123 LaunchPad. If you haven't made a project yet, follow the [Tiva LaunchPad Project](/setup/tiva-project) guide first, and make sure its blinking-LED test works.
:::

Configuring UART0 on the TM4C123 microcontroller involves two stages.

### GPIO Pin Configuration
1. Enable the clock for the UART0 module and GPIO Port A by setting the appropriate bits in the `RCGCUART` and `RCGCGPIO` registers.
2. Enable the alternate function on PA0 (RX) and PA1 (TX) using the `GPIOAFSEL` register.
3. Configure the UART function encoding in the `GPIOPCTL` register (encoding = 1 for UART).
4. Enable the digital function for PA0 and PA1 by setting bits in the `GPIODEN` register.

### UART Module Setup
1. Disable the UART by clearing all bits in the `UARTCTL` register to prevent undefined behavior during configuration.
2. Calculate the baud rate divisor values (for 115200 baud at 50 MHz: `IBRD = 27`, `FBRD = 8`).
3. Write the integer baud rate divisor to the `UARTIBRD` register.
4. Write the fractional baud rate divisor to the `UARTFBRD` register.
5. Configure the line control register (`UARTLCRH`) for 8 data bits, no parity, one stop bit, and FIFO enable (value = `0x70`). Writing to this register latches the baud rate configuration.
6. Select the clock source by writing to the `UARTCC` register (0 = system clock).
7. Enable the UART, transmitter, and receiver by setting the UARTEN, TXE, and RXE bits in the `UARTCTL` register.

## Example: UART Echo Server

Use one set of files: `main.c`, `uart.h` and `uart.c`, or the three `_defines` versions, which use named bits and include each other.

::: code-group
<<< @/snippets/uart/main.c{c} [main.c]
<<< @/snippets/uart/main_defines.c{c} [main_defines.c]
:::

::: code-group
<<< @/snippets/uart/uart.h{c} [uart.h]
<<< @/snippets/uart/uart_defines.h{c} [uart_defines.h]
:::

::: code-group
<<< @/snippets/uart/uart.c{c} [uart.c]
<<< @/snippets/uart/uart_defines.c{c} [uart_defines.c]
:::

`UART0_Init` initializes the UART0 module. It writes the divisors 27 and 8 to `IBRD` and `FBRD` for 115200 baud, `(0x3 << 5) | (1 << 4)` (`0x70`: 8 data bits, FIFOs on) to `LCRH`, and `(1 << 0) | (1 << 8) | (1 << 9)` (UARTEN, TXE, RXE) to `CTL` to switch it on. `UART0_WriteChar` and `UART0_ReadChar` transmit and receive single characters, and `UART0_WriteString`/`UART0_ReadString` build on them to handle whole lines. The main loop prints a greeting, then echoes back every line it receives, prefixed with `Received: `. To communicate with the microcontroller, use a terminal program on your PC such as [PuTTY](https://www.chiark.greenend.org.uk/~sgtatham/putty/latest.html) to send and receive data over the serial port. Make sure the baud rate and other parameters match the configuration in your code. The following image shows how to set up the serial connection in PuTTY:

![PuTTY serial configuration](/putty.png)

Replace the `COM` port with the one assigned to your TM4C123G LaunchPad. You can find it in Device Manager under Ports (COM & LPT). The baud rate must match the one set in your code (e.g., 115200).

<Checklist id="examples" title="Example checklist">

- Did you open PuTTY on your board's COM port at 115200 baud?
- Did "Hello World!" appear when the board started?
- When you typed a line and pressed Enter, did it come back after "Received: "?
- Can you work out the divisors for 115200 baud at 50 MHz, `IBRD` = 27 and `FBRD` = 8?
- Can you say what you'd see if PuTTY and the board used different baud rates?

</Checklist>
