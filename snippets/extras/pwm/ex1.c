#include "TM4C123.h"

int main(void)
{
	SYSCTL->RCGCGPIO  |= (1 << 5);                  // Clock to Port F
	SYSCTL->RCGCTIMER |= (1 << 1);                  // Clock to Timer1
	while ((SYSCTL->PRGPIO  & (1 << 5)) == 0);      // Wait until both are ready
	while ((SYSCTL->PRTIMER & (1 << 1)) == 0);

	GPIOF->AFSEL |= (1 << 2);                       // PF2 (blue LED) driven by a peripheral...
	GPIOF->PCTL   = (GPIOF->PCTL & ~(0xF << 8)) | (0x7 << 8);   // ...T1CCP0: 7 in PF2's field (bits 11:8)
	GPIOF->DEN   |= (1 << 2);                       // Digital pin

	TIMER1->CTL      &= ~(1 << 0);                  // TAEN = 0: stop Timer1A while configuring
	TIMER1->CFG       = 0x4;                        // 16-bit: PWM uses a 16-bit half
	TIMER1->TAMR      = 0x0A;                       // TAAMS = 1 (PWM), TAMR = 2 (periodic)
	TIMER1->TAPR      = 0;                          // No extension: the period fits in 16 bits
	TIMER1->TAILR     = 50000 - 1;                  // Period: 50,000 counts = 1 kHz at 50 MHz
	TIMER1->TAMATCHR  = (50000 - 1) - 500 * 25;     // The pin goes low at the match: 25% high
	TIMER1->CTL      |= (1 << 0);                   // TAEN = 1: start; the pin toggles by itself

	while (1)                                       // Nothing for the CPU to do
	{
	}
}
