#include "TM4C123.h"

volatile uint32_t ms = 0;                           // Milliseconds since start, counted by SysTick

// High time in counts for each brightness level 0-100: 50000 * (level / 100)^2.2,
// computed once on a PC, so equal steps in level look like equal steps in brightness
const uint16_t gamma_table[101] = {
	    0,     2,     9,    22,    42,    69,   103,   144,   193,   250,
	  315,   389,   471,   562,   661,   770,   887,  1014,  1150,  1295,
	 1450,  1614,  1788,  1971,  2165,  2368,  2582,  2805,  3039,  3283,
	 3537,  3802,  4077,  4362,  4658,  4965,  5282,  5611,  5950,  6300,
	 6660,  7032,  7415,  7809,  8214,  8631,  9058,  9497,  9947, 10409,
	10882, 11366, 11863, 12370, 12890, 13420, 13963, 14518, 15084, 15662,
	16252, 16854, 17468, 18093, 18731, 19381, 20043, 20717, 21404, 22102,
	22813, 23536, 24272, 25020, 25780, 26552, 27338, 28135, 28945, 29768,
	30603, 31451, 32312, 33185, 34071, 34970, 35881, 36805, 37743, 38693,
	39656, 40631, 41620, 42622, 43637, 44664, 45705, 46759, 47826, 48907,
	50000
};

void SysTick_Handler(void)                          // Every 1 ms
{
	ms++;
}

void delay_ms(uint32_t n)                           // Wait n milliseconds
{
	uint32_t start = ms;
	while (ms - start < n);
}

// Set the blue LED to a brightness level from 0 (off) to 100 (fully on)
void pwm_set(uint32_t level)
{
	if (level == 0) {                               // Off: take PF2 from the timer, hold it low
		GPIOF->DATA  &= ~(1 << 2);
		GPIOF->AFSEL &= ~(1 << 2);
	} else if (level >= 100) {                      // Fully on: take PF2 from the timer, hold it high
		GPIOF->DATA  |= (1 << 2);
		GPIOF->AFSEL &= ~(1 << 2);
	} else {                                        // In between: inverted PWM, high for TAMATCHR counts
		TIMER1->TAMATCHR = gamma_table[level];
		GPIOF->AFSEL |= (1 << 2);                   // Give PF2 (back) to the timer
	}
}

int main(void)
{
	SYSCTL->RCGCGPIO  |= (1 << 5);                  // Clock to Port F
	SYSCTL->RCGCTIMER |= (1 << 1);                  // Clock to Timer1
	while ((SYSCTL->PRGPIO  & (1 << 5)) == 0);      // Wait until both are ready
	while ((SYSCTL->PRTIMER & (1 << 1)) == 0);

	GPIOF->PCTL = (GPIOF->PCTL & ~(0xF << 8)) | (0x7 << 8);   // PF2's peripheral is T1CCP0 (7 in bits 11:8)
	GPIOF->DIR |= (1 << 2);                         // Output, for when pwm_set() drives it as a GPIO
	GPIOF->DEN |= (1 << 2);                         // Digital pin; AFSEL is left to pwm_set()

	TIMER1->CTL  &= ~(1 << 0);                      // TAEN = 0: stop Timer1A while configuring
	TIMER1->CFG   = 0x4;                            // 16-bit halves
	TIMER1->TAMR  = 0x0A;                           // TAAMS = 1 (PWM), TAMR = 2 (periodic)
	TIMER1->CTL  |= (1 << 6);                       // TAPWML = 1: inverted, high from the match
	TIMER1->TAPR  = 0;                              // No prescaler: the period fits in 16 bits
	TIMER1->TAILR = 50000 - 1;                      // Period: 50,000 counts = 1 kHz at 50 MHz
	pwm_set(0);                                     // Start off
	TIMER1->CTL  |= (1 << 0);                       // TAEN = 1: start; the pin toggles by itself

	SysTick_Config(SystemCoreClock / 1000);         // SysTick interrupt every 1 ms, for delay_ms()

	while (1)                                       // Fade up, then down: about 2 s per breath
	{
		for (uint32_t level = 0; level < 100; level++) {
			pwm_set(level);
			delay_ms(10);
		}
		for (uint32_t level = 100; level > 0; level--) {
			pwm_set(level);
			delay_ms(10);
		}
	}
}
