#include "TM4C123.h"

volatile int32_t level = 25;                        // Brightness now, percent (1 to 99)
volatile int32_t step  = 1;                         // +1 getting brighter, -1 dimming

// Set the duty cycle in percent, kept strictly between 0 and 100
void pwm_set(int32_t percent)
{
	if (percent < 1)  percent = 1;
	if (percent > 99) percent = 99;
	TIMER1->TAMATCHR = (50000 - 1) - 500 * percent; // 500 counts per percent
}

// Every 10 ms: one percent brighter or dimmer, about 2 s per breath
void SysTick_Handler(void)
{
	level += step;
	if (level >= 99) step = -1;
	if (level <= 1)  step = +1;
	pwm_set(level);
}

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
	pwm_set(level);                                 // Starting brightness
	TIMER1->CTL      |= (1 << 0);                   // TAEN = 1: start; the pin toggles by itself

	SysTick_Config(SystemCoreClock / 100);          // SysTick interrupt every 10 ms

	while (1)                                       // The timer makes the signal, SysTick changes it
	{
	}
}
