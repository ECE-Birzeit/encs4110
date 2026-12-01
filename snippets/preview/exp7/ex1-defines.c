// #region full
// #region vars
#include "TM4C123.h"

#define RCGC_GPIOF   (1U << 5)			// RCGCGPIO bit for Port F
#define RED_LED      (1U << 1)			// PF1
#define BLUE_LED     (1U << 2)			// PF2
#define GREEN_LED    (1U << 3)			// PF3
#define LEDS         (RED_LED | BLUE_LED | GREEN_LED)
#define SW1          (1U << 4)			// PF4
#define DEBOUNCE_MS  20					// How long SW1 must stay up after a release

// The colours SW1 steps through
const uint8_t colors[3] = { RED_LED, GREEN_LED, BLUE_LED };

volatile uint32_t ms;					// Milliseconds since reset, counted by SysTick
volatile uint32_t up_ms;				// How long SW1 has been up, in ms
volatile uint32_t color_index;			// The colour now: 0 red, 1 green, 2 blue
volatile uint32_t presses;				// Presses counted, after debouncing
// #endregion vars


// #region handlers
// SW1 pressed: change the colour, then stop listening to SW1
void GPIOF_Handler(void)
{
	GPIOF->ICR = SW1;					// Clear SW1's flag
	GPIOF->IM &= ~SW1;					// Mask SW1: the bounces can't interrupt now
	up_ms = 0;

	color_index = (color_index + 1) % 3;
	GPIOF->DATA = (GPIOF->DATA & ~LEDS) | colors[color_index];
	presses++;
}

// Every 1 ms: count the time, and unmask SW1 once it has been up for DEBOUNCE_MS
void SysTick_Handler(void)
{
	ms++;

	if ((GPIOF->DATA & SW1) == 0)		// SW1 down (or bouncing)
		up_ms = 0;
	else if (++up_ms == DEBOUNCE_MS)	// Up, and quiet for DEBOUNCE_MS
	{
		GPIOF->ICR = SW1;				// Forget the release bounces
		GPIOF->IM |= SW1;				// Listen for the next press
	}
}
// #endregion handlers


// #region main
int main(void)
{
	SYSCTL->RCGCGPIO |= RCGC_GPIOF;				// Clock to Port F
	while ((SYSCTL->PRGPIO & RCGC_GPIOF) == 0);	// Wait until it's ready

	GPIOF->DIR |= LEDS;							// LEDs out
	GPIOF->DIR &= ~SW1;							// SW1 in
	GPIOF->PUR |= SW1;							// SW1 needs the pull-up
	GPIOF->DEN |= LEDS | SW1;

	GPIOF->IS  &= ~SW1;							// SW1 interrupts on an edge...
	GPIOF->IBE &= ~SW1;							// ...one edge only...
	GPIOF->IEV &= ~SW1;							// ...the falling one: a press
	GPIOF->ICR  = SW1;
	GPIOF->IM  |= SW1;
	NVIC_EnableIRQ(GPIOF_IRQn);

	GPIOF->DATA = (GPIOF->DATA & ~LEDS) | colors[0];	// Start on red

	SysTick_Config(SystemCoreClock / 1000);		// Interrupt every 1 ms (after Port F)

	while (1)
	{
	}
}
// #endregion main
// #endregion full
