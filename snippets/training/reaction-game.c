// #region full
#include "TM4C123.h"

// #region yours
// ============================================================================
// Yours
// ============================================================================
volatile uint32_t reaction;                 // Watch these
volatile uint32_t best;
volatile uint32_t false_starts;

// The states, from the diagram: your enum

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
	// Timer0A or Timer1A: 32-bit one-shot, with its interrupt. Loaded and started
	// when a round starts, not here.
	// A second, free-running timer (or SysTick) can measure the reaction.
}

void GPIOF_Handler(void)
{
	// Depends on the state: start a round, react, or a false start. And debounce.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// The random wait is over: green, if the game is still waiting.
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
