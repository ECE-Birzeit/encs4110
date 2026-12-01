#include "TM4C123.h"

volatile uint32_t count;

void PORTS_Config(void)
{
	// Port F: SW1 (PF4) and SW2 (PF0) as inputs with pull-ups (unlock PF0 first)
	// Four LEDs on PD0-PD3 (or PC4-PC7: on Port C, change only bits 4-7) as outputs
}

void show(uint32_t value)
{
	// Light PD0-PD3 with the low 4 bits of value (bit 0 on PD0), leaving the rest of Port D alone
}

void Interrupt_Config(void)
{
	// SW1 and SW2: falling-edge interrupts, in Port F and in the NVIC
}

void GPIOF_Handler(void)
{
	// Which button was it? SW1 counts up, SW2 down, wrapping between 0x0 and 0xF.
	// Show the count. And debounce: one press must count once.
}

void SysTick_Handler(void)
{
	// A 1 ms tick: the debouncing (see the Lab Note "Debouncing with SysTick")
}

int main(void)
{
	PORTS_Config();
	Interrupt_Config();
	show(0);

	while (1)                                       // All the work happens in the handlers
	{
	}
}
