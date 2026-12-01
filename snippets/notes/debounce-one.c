// #region full
#include "TM4C123.h"

// #region vars
// The colours SW1 steps through: red (PF1), green (PF3), blue (PF2)
const uint8_t colors[3] = { (1 << 1), (1 << 3), (1 << 2) };

volatile uint32_t up_ms;                            // How long SW1 has been up, while masked
volatile uint32_t color;                            // The colour now: 0 red, 1 green, 2 blue
volatile uint32_t presses;                          // Presses counted, after debouncing
// #endregion vars

// #region gpio
// SW1's falling edge: a press. Act on it at once, then stop listening to SW1.
void GPIOF_Handler(void)
{
	GPIOF->ICR = (1 << 4);                          // Clear SW1's flag
	GPIOF->IM &= ~(1 << 4);                         // Mask SW1: its bounces can't interrupt now
	up_ms = 0;

	color = (color + 1) % 3;                        // The action: next colour
	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colors[color];
	presses++;
}
// #endregion gpio

// #region systick
// Every 1 ms while SW1 is masked: unmask it once it has been up for 20 ms in a row
void SysTick_Handler(void)
{
	if (GPIOF->IM & (1 << 4))                       // Listening already: nothing to wait for
		return;

	if ((GPIOF->DATA & (1 << 4)) == 0)              // Down: held, or still bouncing
		up_ms = 0;
	else if (++up_ms == 20)                         // Up, and quiet for 20 ms
	{
		GPIOF->ICR = (1 << 4);                      // Forget the release bounces
		GPIOF->IM |= (1 << 4);                      // Listen for the next press
	}
}
// #endregion systick

// #region main
int main(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);                   // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);

	GPIOF->DIR |= 0x0E;                             // PF1-PF3 (LEDs) out
	GPIOF->DIR &= ~(1 << 4);                        // PF4 (SW1) in
	GPIOF->PUR |= (1 << 4);                         // Pull-up: pressed reads 0
	GPIOF->DEN |= 0x0E | (1 << 4);

	GPIOF->IS  &= ~(1 << 4);                        // Edge...
	GPIOF->IBE &= ~(1 << 4);                        // ...one edge...
	GPIOF->IEV &= ~(1 << 4);                        // ...the falling one: a press
	GPIOF->ICR  = (1 << 4);
	GPIOF->IM  |= (1 << 4);
	NVIC_EnableIRQ(GPIOF_IRQn);

	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colors[0];   // Start on red

	SysTick_Config(SystemCoreClock / 1000);         // Every 1 ms. After Port F: the handler reads it

	while (1)
	{
	}
}
// #endregion main
// #endregion full
