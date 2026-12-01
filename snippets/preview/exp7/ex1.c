// #region full
// #region vars
#include "TM4C123.h"

// The colours SW1 steps through: red (PF1), green (PF3), blue (PF2)
const uint8_t colors[3] = { (1U << 1), (1U << 3), (1U << 2) };

volatile uint32_t ms;					// Milliseconds since reset, counted by SysTick
volatile uint32_t up_ms;				// How long SW1 has been up, in ms
volatile uint32_t color_index;			// The colour now: 0 red, 1 green, 2 blue
volatile uint32_t presses;				// Presses counted, after debouncing
// #endregion vars


// #region handlers
// SW1 (PF4) pressed: change the colour, then stop listening to SW1
void GPIOF_Handler(void)
{
	GPIOF->ICR = (1U << 4);				// Clear SW1's flag
	GPIOF->IM &= ~(1U << 4);			// Mask SW1: the bounces can't interrupt now
	up_ms = 0;

	color_index = (color_index + 1) % 3;
	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colors[color_index];	// 0x0E = PF1, PF2, PF3
	presses++;
}

// Every 1 ms: count the time, and unmask SW1 once it has been up for 20 ms
void SysTick_Handler(void)
{
	ms++;

	if ((GPIOF->DATA & (1U << 4)) == 0)	// SW1 down (or bouncing)
		up_ms = 0;
	else if (++up_ms == 20)				// Up, and quiet for 20 ms
	{
		GPIOF->ICR = (1U << 4);			// Forget the release bounces
		GPIOF->IM |= (1U << 4);			// Listen for the next press
	}
}
// #endregion handlers


// #region main
int main(void)
{
	SYSCTL->RCGCGPIO |= (1U << 5);					// Clock to Port F
	while ((SYSCTL->PRGPIO & (1U << 5)) == 0);		// Wait until it's ready

	GPIOF->DIR |= 0x0E;							// PF1, PF2, PF3 (LEDs) out
	GPIOF->DIR &= ~(1U << 4);						// PF4 (SW1) in
	GPIOF->PUR |= (1U << 4);						// SW1 needs the pull-up
	GPIOF->DEN |= 0x0E | (1U << 4);

	GPIOF->IS  &= ~(1U << 4);						// SW1 interrupts on an edge...
	GPIOF->IBE &= ~(1U << 4);						// ...one edge only...
	GPIOF->IEV &= ~(1U << 4);						// ...the falling one: a press
	GPIOF->ICR  = (1U << 4);
	GPIOF->IM  |= (1U << 4);
	NVIC_EnableIRQ(GPIOF_IRQn);

	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colors[0];	// Start on red

	SysTick_Config(SystemCoreClock / 1000);			// Interrupt every 1 ms (after Port F)

	while (1)
	{
	}
}
// #endregion main
// #endregion full
