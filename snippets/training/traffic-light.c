// #region full
#include "TM4C123.h"

// ============================================================================
// Provided
// ============================================================================

// Port F: SW1 (PF4) and SW2 (PF0) as inputs with pull-ups. Port D: PD0-PD3 as outputs.
// (Using PC4-PC7 instead? Change only bits 4-7 of Port C: PC0-PC3 are the debugger's.)
void PORTS_Config(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5) | (1 << 3);        // Clocks to Port F and Port D
	while ((SYSCTL->PRGPIO & 0x28) != 0x28);

	GPIOF->LOCK = 0x4C4F434B;                       // Unlock PF0 (SW2)
	GPIOF->CR  |= (1 << 0);
	GPIOF->LOCK = 0;
	GPIOF->DIR &= ~((1 << 4) | (1 << 0));           // SW1, SW2 in
	GPIOF->PUR |= (1 << 4) | (1 << 0);              // Pull-ups: pressed reads 0
	GPIOF->DEN |= (1 << 4) | (1 << 0);

	GPIOD->DIR |= 0x0F;                             // PD0-PD3 out: the four LEDs
	GPIOD->DEN |= 0x0F;
}

// Light exactly these LEDs: PD0 car red, PD1 car yellow, PD2 car green, PD3 walk.
// show((1 << 2)) is car green only; show(0) is all off.
void show(uint32_t value)
{
	GPIOD->DATA = (GPIOD->DATA & ~0x0F) | (value & 0x0F);
}

// #region yours
// ============================================================================
// Yours
// ============================================================================
// The phases, and how long each lasts: your design

void Timer_Config(void)
{
	// Timer0A: a periodic tick (every 1 s? 0.5 s? your choice) with its interrupt
}

void Interrupt_Config(void)
{
	// SW1 and SW2: falling-edge interrupts, in Port F and in the NVIC
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// One tick: has the current phase lasted long enough? Then the next phase.
}

void GPIOF_Handler(void)
{
	// SW1, the pedestrian button: what does it change, and in which phases?
}

void SysTick_Handler(void)
{
	// A 1 ms tick: the debouncing (see the Lab Note "Debouncing with SysTick")
}

int main(void)
{
	PORTS_Config();
	Timer_Config();
	Interrupt_Config();

	while (1)                                       // All the work happens in the handlers
	{
	}
}
// #endregion yours
// #endregion full
