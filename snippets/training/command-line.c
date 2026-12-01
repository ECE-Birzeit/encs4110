// #region full
#include "TM4C123.h"

// ============================================================================
// Provided: the board. You shouldn't need to change anything in this part.
// ============================================================================

#define RED    (1 << 1)                     // PF1
#define BLUE   (1 << 2)                     // PF2
#define GREEN  (1 << 3)                     // PF3

volatile uint32_t ms;                       // Milliseconds since reset: read it, don't write it

void on_press(int button);                  // Yours, below: called once per press, 0 = SW1, 1 = SW2

// Light exactly these LEDs and no others: set_leds(GREEN), set_leds(RED | GREEN), set_leds(0)
void set_leds(uint32_t leds)
{
	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | (leds & 0x0E);
}

// Buttons, debounced as in the Lab Note "Debouncing with SysTick", Example 2
const uint32_t pin[2] = { (1 << 4), (1 << 0) };     // SW1 = PF4, SW2 = PF0
volatile uint32_t up_ms[2];

void GPIOF_Handler(void)
{
	for (int b = 0; b < 2; b++)
		if (GPIOF->MIS & pin[b])
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM &= ~pin[b];           // Ignore this button's bounces until SysTick unmasks it
			up_ms[b] = 0;
			on_press(b);
		}
}

void SysTick_Handler(void)                  // Every 1 ms
{
	ms++;
	for (int b = 0; b < 2; b++)
	{
		if (GPIOF->IM & pin[b])
			continue;
		if ((GPIOF->DATA & pin[b]) == 0)
			up_ms[b] = 0;
		else if (++up_ms[b] == 20)          // Released and quiet for 20 ms: listen again
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM |= pin[b];
		}
	}
}

void board_init(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);                   // Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->LOCK = 0x4C4F434B;                       // Unlock PF0 (SW2)
	GPIOF->CR  |= (1 << 0);
	GPIOF->LOCK = 0;

	GPIOF->DIR |= 0x0E;                             // LEDs out
	GPIOF->DIR &= ~((1 << 4) | (1 << 0));           // Buttons in, with pull-ups
	GPIOF->PUR |= (1 << 4) | (1 << 0);
	GPIOF->DEN |= 0x0E | (1 << 4) | (1 << 0);

	GPIOF->IS  &= ~((1 << 4) | (1 << 0));           // Falling edge: a press
	GPIOF->IBE &= ~((1 << 4) | (1 << 0));
	GPIOF->IEV &= ~((1 << 4) | (1 << 0));
	GPIOF->ICR  = (1 << 4) | (1 << 0);
	GPIOF->IM  |= (1 << 4) | (1 << 0);
	NVIC_EnableIRQ(GPIOF_IRQn);

	SysTick_Config(SystemCoreClock / 1000);         // The 1 ms clock
	NVIC_SetPriority(SysTick_IRQn, 0);              // Same priority as the buttons
}

// ============================================================================
// Yours
// ============================================================================

// ============================================================================
// Provided: UART0 at 115200 baud, through the USB cable (Experiment 10)
// ============================================================================

void uart_init(void)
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

int uart_ready(void)                        // 1 if a character has arrived (uart_getc won't wait)
{
	return (UART0->FR & (1 << 4)) == 0;
}

char uart_getc(void)                        // Waits for a character
{
	while (UART0->FR & (1 << 4));
	return (char)(UART0->DR & 0xFF);
}

void uart_putnum(uint32_t n)                // A number in decimal
{
	char d[10];
	int i = 0;
	do { d[i++] = '0' + n % 10; n /= 10; } while (n > 0);
	while (i > 0)
		uart_putc(d[--i]);
}

// 1 if the string s begins with prefix: starts_with("blink 200", "blink") is 1
int starts_with(const char *s, const char *prefix)
{
	while (*prefix)
		if (*s++ != *prefix++)
			return 0;
	return 1;
}
// #region yours
// Handle one line typed on the PC, without its Enter.
// Decide what the commands are: "red on", "blink blue 250", "status", "help", ...
void handle_command(const char *line)
{
	if (starts_with(line, "help"))
		uart_puts("Commands: help\r\n");
	else
		uart_puts("Unknown command\r\n");
}

void on_press(int button)
{
	// Report presses to the PC? Be careful: printing from a handler waits for the UART.
	(void)button;
}

int main(void)
{
	char line[40];
	int  len = 0;

	board_init();
	uart_init();
	uart_puts("\r\nTM4C123 ready. Type help\r\n> ");

	while (1)
	{
		if (uart_ready())                   // Collect a line without waiting, so the loop keeps running
		{
			char c = uart_getc();
			if (c == '\r' || c == '\n')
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
				line[len++] = c;
				uart_putc(c);               // Echo it, so you can see what you type
			}
		}

		// Anything that runs over time (blinking, ...) goes here, with `ms`
	}
}
// #endregion yours
// #endregion full
