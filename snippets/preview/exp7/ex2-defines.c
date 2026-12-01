// #region full
// #region handler
#include "TM4C123.h"

#define RCGC_GPIOF    (1U << 5)			// RCGCGPIO bit for Port F
#define RCGC_TIMER1   (1U << 1)			// RCGCTIMER bit for Timer1
#define BLUE_LED      (1U << 2)			// PF2

#define CFG_16BIT     0x4				// CFG: two 16-bit timers
#define TAMR_PERIODIC 0x2				// TAMR: periodic, counting down
#define CTL_TAEN      (1U << 0)			// CTL: Timer A enable
#define TATO          (1U << 0)			// IMR, ICR: Timer A time-out
#define PRESCALE      199				// Divide by 200: 50 MHz -> 250 kHz
#define LOAD_250MS    (62500 - 1)		// 62,500 ticks of 4 us = 250 ms

// Timer1A ran out (every 250 ms): toggle the blue LED
void TIMER1A_Handler(void)
{
	TIMER1->ICR = TATO;					// Clear the time-out flag
	GPIOF->DATA ^= BLUE_LED;			// Toggle the blue LED
}
// #endregion handler


// #region main
int main(void)
{
	SYSCTL->RCGCGPIO  |= RCGC_GPIOF;				// Clock to Port F
	SYSCTL->RCGCTIMER |= RCGC_TIMER1;				// Clock to Timer1
	while ((SYSCTL->PRGPIO  & RCGC_GPIOF)  == 0);	// Wait until both are ready
	while ((SYSCTL->PRTIMER & RCGC_TIMER1) == 0);

	GPIOF->DIR |= BLUE_LED;							// Blue LED out
	GPIOF->DEN |= BLUE_LED;

	TIMER1->CTL  &= ~CTL_TAEN;						// Stop it while configuring
	TIMER1->CFG   = CFG_16BIT;
	TIMER1->TAMR  = TAMR_PERIODIC;
	TIMER1->TAPR  = PRESCALE;
	TIMER1->TAILR = LOAD_250MS;
	TIMER1->ICR   = TATO;							// Clear any old time-out
	TIMER1->IMR  |= TATO;							// Interrupt on time-out
	NVIC_EnableIRQ(TIMER1A_IRQn);					// Timer1A is interrupt 21
	TIMER1->CTL  |= CTL_TAEN;						// Start

	while (1)
	{
	}
}
// #endregion main
// #endregion full
