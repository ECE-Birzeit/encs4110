#include "TM4C123.h"

int main(void)
{
	SYSCTL->RCGCGPIO |= (1U << 5);                  // Clock to Port F
	while ((SYSCTL->PRGPIO & (1U << 5)) == 0);      // Wait until Port F is ready

	GPIOF->PUR |= (1U << 4);                        // Pull-up on SW1 (PF4)
	GPIOF->DIR |= (1U << 1);                        // Red LED (PF1) out
	GPIOF->DIR &= ~(1U << 4);                       // SW1 (PF4) in
	GPIOF->DEN |= (1U << 1) | (1U << 4);            // Both digital

	while (1)
	{
		if ((GPIOF->DATA & (1U << 4)) == 0)         // SW1 pressed (the pull-up makes it active low)
			GPIOF->DATA |= (1U << 1);               // Red LED on
		else
			GPIOF->DATA &= ~(1U << 1);              // Red LED off
	}
}
