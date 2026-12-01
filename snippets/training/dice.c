// #region full
#include "TM4C123.h"

// #region yours
// ============================================================================
// Yours
// ============================================================================
volatile uint32_t result;                   // The last roll: 1 to 6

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
	// Timer0A: one-shot, with its interrupt. Each time-out is one colour step of the roll.
}

void GPIOF_Handler(void)
{
	// SW1: start a roll (unless one is running). And debounce.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// Next colour. Each step a bit longer than the last: reload the timer and start it again,
	// or stop and show the result on the four LEDs.
}

void SysTick_Handler(void)
{
	// A 1 ms tick: the debouncing (see the Lab Note "Debouncing with SysTick")
}

int main(void)
{
	PORTS_Config();
	Interrupt_Config();
	Timer_Config();

	while (1)                                       // All the work happens in the handlers
	{
	}
}
// #endregion yours
// #endregion full
