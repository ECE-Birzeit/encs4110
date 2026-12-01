// #region full
#include "TM4C123.h"

// #region vars
#define LONG_MS   1000                              // Held this long: a long press
#define REPEAT_MS 200                               // Then, while still held, repeat this often

volatile uint32_t up_ms;                            // How long SW1 has been up, while masked
volatile uint32_t down_ms;                          // How long SW1 has been held
volatile uint32_t count;                            // What the button changes
// #endregion vars

// #region gpio
// The press, debounced as in Debouncing with SysTick, Example 1
void GPIOF_Handler(void)
{
	GPIOF->ICR = (1 << 4);
	GPIOF->IM &= ~(1 << 4);
	up_ms   = 0;
	down_ms = 0;

	count++;                                        // Short press: one step, at once
	GPIOF->DATA ^= (1 << 3);                        // Green toggles with every step
}
// #endregion gpio

// #region systick
// Every 1 ms while SW1 is masked: time the hold, and unmask after a settled release
void SysTick_Handler(void)
{
	if (GPIOF->IM & (1 << 4))
		return;

	if ((GPIOF->DATA & (1 << 4)) == 0)              // Still held
	{
		up_ms = 0;
		down_ms++;

		if (down_ms == LONG_MS)                     // Exactly once per hold: the long press
			GPIOF->DATA |= (1 << 1);                // Red on: "this is a long press"

		if (down_ms >= LONG_MS && (down_ms - LONG_MS) % REPEAT_MS == 0)
		{
			count++;                                // Auto-repeat while held
			GPIOF->DATA ^= (1 << 3);
		}
	}
	else if (++up_ms == 20)                         // Released, and quiet for 20 ms
	{
		GPIOF->DATA &= ~(1 << 1);                   // Red off
		GPIOF->ICR = (1 << 4);
		GPIOF->IM |= (1 << 4);
	}
}
// #endregion systick

// #region main
int main(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);                   // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);

	GPIOF->DIR |= (1 << 1) | (1 << 3);              // Red and green out
	GPIOF->DIR &= ~(1 << 4);                        // SW1 in
	GPIOF->PUR |= (1 << 4);
	GPIOF->DEN |= (1 << 1) | (1 << 3) | (1 << 4);

	GPIOF->IS  &= ~(1 << 4);                        // Falling edge
	GPIOF->IBE &= ~(1 << 4);
	GPIOF->IEV &= ~(1 << 4);
	GPIOF->ICR  = (1 << 4);
	GPIOF->IM  |= (1 << 4);
	NVIC_EnableIRQ(GPIOF_IRQn);

	SysTick_Config(SystemCoreClock / 1000);
	NVIC_SetPriority(SysTick_IRQn, 0);              // Both handlers change count and DATA

	while (1)
	{
	}
}
// #endregion main
// #endregion full
