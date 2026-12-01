// #region full
#include "TM4C123.h"

// #region yours
// ============================================================================
// Yours
// ============================================================================
uint8_t  seq[32];                           // The sequence: 0 red (SW1), 1 green (SW2), 2 blue (PE0)
uint32_t len;                               // Its length
uint32_t pos;                               // How far the player has got
volatile uint32_t best;

// The states: your enum

void PORTS_Config(void)
{
	// Port F: the RGB LED, SW1 and SW2. Port E: PE0 as an input with its pull-up.
}

void Interrupt_Config(void)
{
	// Falling-edge interrupts on SW1, SW2 and PE0: Port F, Port E, and both in the NVIC
}

void Timer_Config(void)
{
	// Timer0A: steps the sequence while the board is showing it
}

void GPIOF_Handler(void)
{
	// SW1 or SW2, during the player's turn: compare with seq[pos]. And debounce.
}

void GPIOE_Handler(void)
{
	// The third button, the same way
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// The next step of showing the sequence: a colour on, or a gap.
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
