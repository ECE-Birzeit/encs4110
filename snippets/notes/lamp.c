// #region full
#include "TM4C123.h"

#define BLUE  (1 << 2)                              // PF2
#define GREEN (1 << 3)                              // PF3
#define SW1   (1 << 4)                              // PF4: pressed reads 0

// #region states
typedef enum { OFF, ON, BLINK } State;              // One name per circle in the diagram
// #endregion states

// #region events
volatile uint32_t ms;                               // Milliseconds since reset

void SysTick_Handler(void)
{
	ms++;
}

// Returns 1 once per press of SW1. Checks every 10 ms, so bounce is ignored.
int sw1_pressed(void)
{
	static uint32_t last_check = 0;
	static uint8_t  was_down = 0;
	uint32_t now = ms;

	if (now - last_check < 10)
		return 0;
	last_check = now;

	uint8_t down = (GPIOF->DATA & SW1) == 0;
	int pressed = down && !was_down;                // Down now, up last time: a new press
	was_down = down;
	return pressed;
}
// #endregion events

// #region main
int main(void)
{
	State    state = OFF;
	uint32_t on_since = 0;                          // When ON started
	uint32_t last_blink = 0;                        // When blue last toggled

	SYSCTL->RCGCGPIO |= (1 << 5);                   // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->DIR |= GREEN | BLUE;                     // LEDs out
	GPIOF->DIR &= ~SW1;                             // SW1 in
	GPIOF->PUR |= SW1;
	GPIOF->DEN |= GREEN | BLUE | SW1;
	SysTick_Config(SystemCoreClock / 1000);         // ms starts counting

	while (1)
	{
		int      pressed = sw1_pressed();           // Read every event once per loop
		uint32_t now = ms;

		switch (state)
		{
			case OFF:
				if (pressed)                        // Arrow OFF to ON
				{
					GPIOF->DATA |= GREEN;
					on_since = now;
					state = ON;
				}
				break;

			case ON:
				if (pressed)                        // Arrow ON to BLINK
				{
					GPIOF->DATA &= ~GREEN;
					last_blink = now;
					state = BLINK;
				}
				else if (now - on_since >= 10000)   // Arrow ON to OFF
				{
					GPIOF->DATA &= ~GREEN;
					state = OFF;
				}
				break;

			case BLINK:
				if (pressed)                        // Arrow BLINK to OFF
				{
					GPIOF->DATA &= ~BLUE;
					state = OFF;
				}
				else if (now - last_blink >= 250)   // Loop on BLINK
				{
					last_blink += 250;
					GPIOF->DATA ^= BLUE;
				}
				break;
		}
	}
}
// #endregion main
// #endregion full
