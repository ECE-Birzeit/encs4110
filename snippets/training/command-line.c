// #region full
#include "TM4C123.h"

// ============================================================================
// Provided: UART0 at 115200 baud, through the USB cable (Experiment 10)
// ============================================================================

void UART_Config(void)
{
	SYSCTL->RCGCUART |= (1 << 0);
	SYSCTL->RCGCGPIO |= (1 << 0);
	while ((SYSCTL->PRUART & (1 << 0)) == 0);
	while ((SYSCTL->PRGPIO & (1 << 0)) == 0);
	GPIOA->AFSEL |= (1 << 0) | (1 << 1);
	GPIOA->PCTL   = (GPIOA->PCTL & ~0xFF) | 0x11;
	GPIOA->DEN   |= (1 << 0) | (1 << 1);
	UART0->CTL  = 0;
	UART0->IBRD = 27;
	UART0->FBRD = 8;
	UART0->LCRH = (0x3 << 5) | (1 << 4);
	UART0->CC   = 0;
	UART0->CTL  = (1 << 0) | (1 << 8) | (1 << 9);
}

void uart_putc(char c)
{
	while (UART0->FR & (1 << 5));
	UART0->DR = c;
}

void uart_puts(const char *s)
{
	while (*s)
		uart_putc(*s++);
}

char uart_getc(void)                        // Waits for a character
{
	while (UART0->FR & (1 << 4));
	return (char)(UART0->DR & 0xFF);
}

// 1 if s begins with prefix: starts_with("blink 200", "blink") is 1
int starts_with(const char *s, const char *prefix)
{
	while (*prefix)
		if (*s++ != *prefix++)
			return 0;
	return 1;
}

// #region yours
// ============================================================================
// Yours
// ============================================================================
void PORTS_Config(void)
{
	// Port F: the onboard RGB LED (PF1-PF3) and the buttons you use
	// Four LEDs on PD0-PD3 or PC4-PC7 (on Port C, change only bits 4-7)
}

void Interrupt_Config(void)
{
	// SW1 and SW2: falling-edge interrupts, in Port F and in the NVIC
}

void Timer_Config(void)
{
	// Timer0A: periodic, for blinking
}

void GPIOF_Handler(void)
{
	// Count the presses for "status". Don't print from here: printing waits for the UART.
	// And debounce.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// Blink whatever is set to blink
}

void SysTick_Handler(void)
{
	// A 1 ms tick: the debouncing (see the Lab Note "Debouncing with SysTick")
}

// One line typed on the PC, without its Enter. The commands are your design.
void handle_command(const char *line)
{
	if (starts_with(line, "help"))
		uart_puts("Commands: help\r\n");
	else
		uart_puts("Unknown command\r\n");
}

int main(void)
{
	char line[40];
	int  len = 0;

	PORTS_Config();
	Interrupt_Config();
	Timer_Config();
	UART_Config();
	uart_puts("\r\nReady. Type help\r\n> ");

	while (1)                                   // Collect a line, then handle it
	{
		char ch = uart_getc();
		if (ch == '\r' || ch == '\n')
		{
			uart_puts("\r\n");
			line[len] = '\0';
			if (len > 0)
				handle_command(line);
			len = 0;
			uart_puts("> ");
		}
		else if (len < (int)sizeof line - 1)
		{
			line[len++] = ch;
			uart_putc(ch);                      // Echo, so you see what you type
		}
	}
}
// #endregion yours
// #endregion full
