#include "uart.h"

void UART0_Init(void)
{
	SYSCTL->RCGCUART |= (1U << 0);                  // Clock to UART0
	SYSCTL->RCGCGPIO |= (1U << 0);                  // Clock to Port A
	while ((SYSCTL->PRUART & (1U << 0)) == 0);      // Wait until both are ready
	while ((SYSCTL->PRGPIO & (1U << 0)) == 0);

	GPIOA->AFSEL |= (1U << 0) | (1U << 1);          // PA0 (U0RX) and PA1 (U0TX): alternate function...
	GPIOA->PCTL   = (GPIOA->PCTL & ~0xFF) | 0x11;   // ...UART0: 1 in each pin's 4-bit PCTL field
	GPIOA->DEN   |= (1U << 0) | (1U << 1);

	UART0->CTL  = 0;                                // Off while configuring
	UART0->IBRD = 27;                               // 50 MHz / (16 * 115200) = 27.13...
	UART0->FBRD = 8;                                // 0.13 * 64 + 0.5 = 8
	UART0->LCRH = (0x3U << 5) | (1U << 4);          // WLEN = 3: 8 data bits; FEN: FIFOs on
	UART0->CC   = 0;                                // Clock from the system clock
	UART0->CTL  = (1U << 0) | (1U << 8) | (1U << 9);    // UARTEN, TXE, RXE: on, transmit and receive
}

void UART0_WriteChar(char c)
{
	while (UART0->FR & (1U << 5));                  // TXFF: wait while the transmit FIFO is full
	UART0->DR = c;
}

void UART0_WriteString(char *str)
{
	while (*str)                                    // Up to the terminating '\0'
		UART0_WriteChar(*str++);
}

char UART0_ReadChar(void)
{
	while (UART0->FR & (1U << 4));                  // RXFE: wait while the receive FIFO is empty
	return (char)(UART0->DR & 0xFF);
}

void UART0_ReadString(char *buffer, int maxLen)
{
	int i = 0;
	char c;

	while (i < maxLen - 1)                          // Leave room for the '\0'
	{
		c = UART0_ReadChar();
		if (c == '\r' || c == '\n')                 // Enter ends the line
			break;
		buffer[i++] = c;
	}
	buffer[i] = '\0';
}
