#include "TM4C123.h"

// The LCD: paste the I2C and LCD functions from the I2C LCD experiment, Example 2, here.
// They need a 1 ms SysTick clock for delay_ms(), and must never be called from a handler.

volatile uint32_t cs;                       // The time, in hundredths of a second

void PORTS_Config(void)
{
	// Port F: SW1 and SW2
}

void Interrupt_Config(void)
{
	// SW1 and SW2: falling-edge interrupts, in Port F and in the NVIC
}

void Timer_Config(void)
{
	// Timer0A: periodic, every 10 ms, with its interrupt
}

void GPIOF_Handler(void)
{
	// SW1: start or stop. SW2: lap while running, reset while stopped.
	// No LCD functions here.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// While running: one more hundredth
}

void SysTick_Handler(void)
{
	// Every 1 ms: the clock for delay_ms(), and the debouncing
}

int main(void)
{
	PORTS_Config();
	Interrupt_Config();
	SysTick_Config(SystemCoreClock / 1000);     // The 1 ms clock
	Timer_Config();
	// Start the LCD here, and print the first screen

	while (1)                                   // The LCD is too slow for a handler: redraw here
	{
		// When the time or the laps have changed, redraw what changed
	}
}
