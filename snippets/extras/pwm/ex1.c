#include "TM4C123.h"

volatile int32_t level = 1;                         // Brightness level now, 1 to 99: start dark
volatile int32_t step  = 1;                         // +1 getting brighter, -1 dimming

// High time in counts for each brightness level 0-100: 50000 * (level / 100)^2.2,
// computed once on a PC. The eye sees level 50 as half as bright, though it is only 22% duty.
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

// Show a brightness level from 1 to 99, as the eye sees it: the table turns it into a high time
void pwm_set(int32_t percent)
{
	if (percent < 1)  percent = 1;
	if (percent > 99) percent = 99;
	TIMER1->TAMATCHR = (50000 - 1) - gamma_table[percent];   // high time from the table
}

// Every 10 ms: one level brighter or dimmer, about 2 s per breath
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
