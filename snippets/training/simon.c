#include "TM4C123.h"

uint8_t  seq[32];                           // The sequence: 0 red, 1 green, 2 blue
uint32_t len;                               // Its length
uint32_t pos;                               // How far the player has got
volatile uint32_t best;

// The states: your enum

void PORTS_Config(void)
{
	// Port D: PD0-PD2 as outputs, the red, green and blue LEDs
	// Port E: PE0-PE2 as inputs with their pull-ups, the three buttons
}

void Interrupt_Config(void)
{
	// PE0-PE2: falling-edge interrupts, in Port E and in the NVIC
}

void Timer_Config(void)
{
	// Timer0A: steps through the sequence while the board is playing it
}

void GPIOE_Handler(void)
{
	// Which of the three buttons? During the player's turn: compare with seq[pos].
	// And debounce all three.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// The next step of playing the sequence: an LED on, or a gap.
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
