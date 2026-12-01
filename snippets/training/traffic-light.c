#include "TM4C123.h"

void PORTS_Config(void)
{
	// Port F: SW1 (PF4) and SW2 (PF0) as inputs with pull-ups (unlock PF0 first)
	// Four LEDs on PD0-PD3 (car red, car yellow, car green, walk) (or PC4-PC7: on Port C, change only bits 4-7) as outputs
}

void show(uint32_t value)
{
	// Light exactly these LEDs: show(1 << 2) is car green only, show(0) all off, leaving the rest of Port D alone
}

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
