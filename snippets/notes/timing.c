// #region full
#include "TM4C123.h"

// #region clock
volatile uint32_t ms;                               // Milliseconds since reset

void SysTick_Handler(void)
{
	ms++;
}

uint32_t millis(void)
{
	return ms;
}
// #endregion clock

// #region main
int main(void)
{
	uint32_t last_red = 0, last_blue = 0, last_check = 0;
	uint32_t green_until = 0;

	SYSCTL->RCGCGPIO |= (1 << 5);                   // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->DIR |= (1 << 1) | (1 << 2) | (1 << 3);   // LEDs out
	GPIOF->DIR &= ~(1 << 4);                        // SW1 in
	GPIOF->PUR |= (1 << 4);
	GPIOF->DEN |= (1 << 1) | (1 << 2) | (1 << 3) | (1 << 4);

	SysTick_Config(SystemCoreClock / 1000);         // The 1 ms clock

	while (1)
	{
		uint32_t now = millis();

		if (now - last_red >= 500)                  // Task 1: red every 500 ms
		{
			last_red += 500;
			GPIOF->DATA ^= (1 << 1);
		}

		if (now - last_blue >= 300)                 // Task 2: blue every 300 ms
		{
			last_blue += 300;
			GPIOF->DATA ^= (1 << 2);
		}

		if (now - last_check >= 10)                 // Task 3: look at SW1 every 10 ms
		{
			last_check = now;
			if ((GPIOF->DATA & (1 << 4)) == 0)      // Pressed: green for 2 s from now
				green_until = now + 2000;
		}

		if ((int32_t)(green_until - now) > 0)       // Task 4: green while the 2 s run
			GPIOF->DATA |= (1 << 3);
		else
			GPIOF->DATA &= ~(1 << 3);
	}
}
// #endregion main
// #endregion full
