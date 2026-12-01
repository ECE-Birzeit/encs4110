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

// Show the low 4 bits of value on PD0-PD3 (bit 0 on PD0)
void show(uint32_t value)
{
	GPIOD->DATA = (GPIOD->DATA & ~0x0F) | (value & 0x0F);
}

// #region yours
// ============================================================================
// Yours
// ============================================================================
volatile uint32_t count;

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
// #endregion yours
// #endregion full
