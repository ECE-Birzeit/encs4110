#include "TM4C123.h"

#define RCGC_GPIOF       (1 << 5)       // RCGCGPIO bit for Port F
#define RCGC_TIMER1      (1 << 1)       // RCGCTIMER bit for Timer1

// PF2 is the blue LED and also T1CCP0, Timer1A's output
#define BLUE_LED         (1 << 2)
#define PCTL_PF2_MASK    (0xF << 8)     // PF2's field in GPIOF->PCTL: bits 11:8
#define PCTL_PF2_T1CCP0  (0x7 << 8)     // 7 selects T1CCP0

#define CTL_TAEN         (1 << 0)       // CTL: Timer A enable
#define CFG_16BIT        0x4            // CFG: split into two 16-bit timers
#define TAMR_PWM         0x0A           // TAMR: TAAMS = 1 (PWM), TACMR = 0, TAMR = 2 (periodic)

#define PERIOD           50000          // Counts per period: 50 MHz / 50,000 = 1 kHz
#define DUTY             25             // Duty cycle, percent

int main(void)
{
	SYSCTL->RCGCGPIO  |= RCGC_GPIOF;                // Clock to Port F
	SYSCTL->RCGCTIMER |= RCGC_TIMER1;               // Clock to Timer1
	while ((SYSCTL->PRGPIO  & RCGC_GPIOF)  == 0);   // Wait until both are ready
	while ((SYSCTL->PRTIMER & RCGC_TIMER1) == 0);

	GPIOF->AFSEL |= BLUE_LED;                       // PF2 driven by a peripheral...
	GPIOF->PCTL   = (GPIOF->PCTL & ~PCTL_PF2_MASK) | PCTL_PF2_T1CCP0;   // ...Timer1A
	GPIOF->DEN   |= BLUE_LED;                       // Digital pin

	TIMER1->CTL      &= ~CTL_TAEN;                  // Stop Timer1A while configuring
	TIMER1->CFG       = CFG_16BIT;
	TIMER1->TAMR      = TAMR_PWM;
	TIMER1->TAPR      = 0;                          // No extension: the period fits in 16 bits
	TIMER1->TAILR     = PERIOD - 1;
	TIMER1->TAMATCHR  = (PERIOD - 1) - (PERIOD / 100) * DUTY;   // The pin goes low at the match
	TIMER1->CTL      |= CTL_TAEN;                   // Start; the pin toggles by itself

	while (1)                                       // Nothing for the CPU to do
	{
	}
}
