// #region full
#include "TM4C123.h"

// #region vars
#define BUTTONS   2
#define SETTLE_MS 20                                // How long a button must stay up after a release
#define LONG_MS   1000                              // Held this long: a long press

const uint32_t pin[BUTTONS] = { (1 << 4), (1 << 0) };   // SW1 = PF4, SW2 = PF0
volatile uint32_t up_ms[BUTTONS];                   // How long each button has been up, while masked
volatile uint32_t down_ms[BUTTONS];                 // How long each button has been held
volatile uint32_t presses[BUTTONS];                 // Presses counted, after debouncing
// #endregion vars

// #region actions
void on_press(int b)                                // Once per press, at the press
{
	presses[b]++;
	GPIOF->DATA ^= (b == 0) ? (1 << 1) : (1 << 2);  // SW1 toggles red, SW2 toggles blue
}

void on_long_press(int b)                           // Once per hold, after LONG_MS
{
	(void)b;
	GPIOF->DATA &= ~((1 << 1) | (1 << 2));          // Either button held: both LEDs off
}
// #endregion actions

// #region gpio
// A falling edge on a button: a press. Act on it at once, then mask that button only.
void GPIOF_Handler(void)
{
	for (int b = 0; b < BUTTONS; b++)
	{
		if (GPIOF->MIS & pin[b])
		{
			GPIOF->ICR = pin[b];                    // Clear its flag
			GPIOF->IM &= ~pin[b];                   // Mask it: its bounces can't interrupt now
			up_ms[b]   = 0;
			down_ms[b] = 0;
			on_press(b);
		}
	}
}
// #endregion gpio

// #region systick
// Every 1 ms, for each masked button: time the hold, and unmask it once it has been
// up for SETTLE_MS in a row.
void SysTick_Handler(void)
{
	for (int b = 0; b < BUTTONS; b++)
	{
		if (GPIOF->IM & pin[b])                     // Listening already: nothing to wait for
			continue;

		if ((GPIOF->DATA & pin[b]) == 0)            // Down: held, or still bouncing
		{
			up_ms[b] = 0;
			if (++down_ms[b] == LONG_MS)            // Held long enough: once per hold
				on_long_press(b);
		}
		else if (++up_ms[b] == SETTLE_MS)           // Up, and quiet for SETTLE_MS
		{
			GPIOF->ICR = pin[b];                    // Forget the release bounces
			GPIOF->IM |= pin[b];                    // Listen for the next press
		}
	}
}
// #endregion systick

// #region main
int main(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);                   // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);

	GPIOF->LOCK = 0x4C4F434B;                       // Unlock PF0 (SW2)
	GPIOF->CR  |= (1 << 0);
	GPIOF->LOCK = 0;

	GPIOF->DIR |= (1 << 1) | (1 << 2);              // Red and blue LEDs out
	GPIOF->DIR &= ~((1 << 4) | (1 << 0));           // SW1 and SW2 in
	GPIOF->PUR |= (1 << 4) | (1 << 0);              // Pull-ups: a pressed button reads 0
	GPIOF->DEN |= (1 << 1) | (1 << 2) | (1 << 4) | (1 << 0);

	GPIOF->IS  &= ~((1 << 4) | (1 << 0));           // Edge...
	GPIOF->IBE &= ~((1 << 4) | (1 << 0));           // ...one edge...
	GPIOF->IEV &= ~((1 << 4) | (1 << 0));           // ...the falling one: a press
	GPIOF->ICR  = (1 << 4) | (1 << 0);
	GPIOF->IM  |= (1 << 4) | (1 << 0);
	NVIC_EnableIRQ(GPIOF_IRQn);                     // GPIOF keeps its reset priority, 0

	SysTick_Config(SystemCoreClock / 1000);         // Every 1 ms. After Port F: the handler reads it
	NVIC_SetPriority(SysTick_IRQn, 0);              // Same priority as GPIOF: neither can interrupt the other

	while (1)
	{
	}
}
// #endregion main
// #endregion full
