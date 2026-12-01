// #region full
// #region handler
#include "TM4C123.h"

// Timer1A ran out (every 250 ms): toggle the blue LED
void TIMER1A_Handler(void)
{
	TIMER1->ICR = (1U << 0);			// Clear the time-out flag (TATOCINT)
	GPIOF->DATA ^= (1U << 2);			// Toggle the blue LED (PF2)
}
// #endregion handler


// #region main
int main(void)
{
	SYSCTL->RCGCGPIO  |= (1U << 5);				// Clock to Port F
	SYSCTL->RCGCTIMER |= (1U << 1);				// Clock to Timer1
	while ((SYSCTL->PRGPIO  & (1U << 5)) == 0);	// Wait until both are ready
	while ((SYSCTL->PRTIMER & (1U << 1)) == 0);

	GPIOF->DIR |= (1U << 2);					// Blue LED (PF2) out
	GPIOF->DEN |= (1U << 2);

	TIMER1->CTL  &= ~(1U << 0);					// TAEN = 0: stop it while configuring
	TIMER1->CFG   = 0x4;						// 16-bit timer
	TIMER1->TAMR  = 0x2;						// Periodic, counting down
	TIMER1->TAPR  = 199;						// Prescaler: divide by 200 -> 250 kHz
	TIMER1->TAILR = 62500 - 1;					// 62,500 ticks of 4 us = 250 ms
	TIMER1->ICR   = (1U << 0);					// Clear any old time-out
	TIMER1->IMR  |= (1U << 0);					// TATOIM: interrupt on time-out
	NVIC_EnableIRQ(TIMER1A_IRQn);				// Timer1A is interrupt 21
	TIMER1->CTL  |= (1U << 0);					// TAEN = 1: start

	while (1)
	{
	}
}
// #endregion main
// #endregion full
