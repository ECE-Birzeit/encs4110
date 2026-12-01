// #region full
#include "TM4C123.h"

// #region vars
#define BUTTONS 2

const uint32_t pin[BUTTONS] = { (1 << 4), (1 << 0) };   // SW1 = PF4, SW2 = PF0
const uint8_t colors[3] = { (1 << 1), (1 << 3), (1 << 2) }; // Red, green, blue

volatile uint32_t up_ms[BUTTONS];                   // How long each button has been up, while masked
volatile uint32_t color;                            // The colour now: 0 red, 1 green, 2 blue
volatile uint32_t presses[BUTTONS];                 // Presses counted per button
// #endregion vars

// #region action
void on_press(int b)                                // Once per press: SW1 next colour, SW2 previous
{
	color = (b == 0) ? (color + 1) % 3 : (color + 2) % 3;
	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colors[color];
	presses[b]++;
}
// #endregion action

// #region gpio
// A falling edge on any button: act on each one that fired, then mask only that one
void GPIOF_Handler(void)
{
	for (int b = 0; b < BUTTONS; b++)
	{
		if (GPIOF->MIS & pin[b])                    // This button fired (two can at once)
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM &= ~pin[b];
			up_ms[b] = 0;
			on_press(b);
		}
	}
}
// #endregion gpio

// #region systick
// Every 1 ms: each masked button is unmasked once it has been up for 20 ms in a row
void SysTick_Handler(void)
{
	for (int b = 0; b < BUTTONS; b++)
	{
		if (GPIOF->IM & pin[b])                     // Listening already
			continue;

		if ((GPIOF->DATA & pin[b]) == 0)            // Down: held, or bouncing
			up_ms[b] = 0;
		else if (++up_ms[b] == 20)                  // Up, and quiet for 20 ms
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM |= pin[b];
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

	GPIOF->DIR |= 0x0E;                             // PF1-PF3 (LEDs) out
	GPIOF->DIR &= ~((1 << 4) | (1 << 0));           // SW1 and SW2 in
	GPIOF->PUR |= (1 << 4) | (1 << 0);              // Pull-ups: pressed reads 0
	GPIOF->DEN |= 0x0E | (1 << 4) | (1 << 0);

	GPIOF->IS  &= ~((1 << 4) | (1 << 0));           // Edge...
	GPIOF->IBE &= ~((1 << 4) | (1 << 0));           // ...one edge...
	GPIOF->IEV &= ~((1 << 4) | (1 << 0));           // ...the falling one: a press
	GPIOF->ICR  = (1 << 4) | (1 << 0);
	GPIOF->IM  |= (1 << 4) | (1 << 0);
	NVIC_EnableIRQ(GPIOF_IRQn);                     // GPIOF keeps its reset priority, 0

	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | colors[0];   // Start on red

	SysTick_Config(SystemCoreClock / 1000);         // Every 1 ms (sets SysTick's priority to 7)
	NVIC_SetPriority(SysTick_IRQn, 0);              // Same as GPIOF: neither can interrupt the other

	while (1)
	{
	}
}
// #endregion main
// #endregion full
