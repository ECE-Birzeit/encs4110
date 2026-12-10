#include "TM4C123.h"

#define RCGC_GPIOF       (1 << 5)       // RCGCGPIO bit for Port F
#define RCGC_TIMER1      (1 << 1)       // RCGCTIMER bit for Timer1

// PF2 is the blue LED and also T1CCP0, Timer1A's output
#define BLUE_LED         (1 << 2)
#define PCTL_PF2_MASK    (0xF << 8)     // PF2's field in GPIOF->PCTL: bits 11:8
#define PCTL_PF2_T1CCP0  (0x7 << 8)     // 7 selects T1CCP0

#define CTL_TAEN         (1 << 0)       // CTL: Timer A enable
#define CTL_TAPWML       (1 << 6)       // CTL: Timer A PWM output inverted
#define CFG_16BIT        0x4            // CFG: split into two 16-bit timers
#define TAMR_PWM         0x0A           // TAMR: TAAMS = 1 (PWM), TACMR = 0, TAMR = 2 (periodic)

#define PERIOD           50000          // Counts per period: 50 MHz / 50,000 = 1 kHz
#define LEVEL_FULL       100            // Brightness levels run from 0 (off) to 100 (fully on)
#define STEP_MS          10             // Time per level while fading

volatile uint32_t ms = 0;               // Milliseconds since start, counted by SysTick

// High time in counts for each brightness level 0-100: PERIOD * (level / 100)^GAMMA,
// with GAMMA = 2.2, computed once on a PC. Recompute it if you change PERIOD.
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

void SysTick_Handler(void)              // Every 1 ms
{
	ms++;
}

void delay_ms(uint32_t n)               // Wait n milliseconds
{
	uint32_t start = ms;
	while (ms - start < n);
}

// Set the blue LED to a brightness level from 0 (off) to LEVEL_FULL (fully on)
void pwm_set(uint32_t level)
{
	if (level == 0) {                               // Off: take PF2 from the timer, hold it low
		GPIOF->DATA  &= ~BLUE_LED;
		GPIOF->AFSEL &= ~BLUE_LED;
	} else if (level >= LEVEL_FULL) {               // Fully on: take PF2 from the timer, hold it high
		GPIOF->DATA  |= BLUE_LED;
		GPIOF->AFSEL &= ~BLUE_LED;
	} else {                                        // In between: inverted PWM, high for TAMATCHR counts
		TIMER1->TAMATCHR = gamma_table[level];
		GPIOF->AFSEL |= BLUE_LED;                   // Give PF2 (back) to the timer
	}
}

int main(void)
{
	SYSCTL->RCGCGPIO  |= RCGC_GPIOF;                // Clock to Port F
	SYSCTL->RCGCTIMER |= RCGC_TIMER1;               // Clock to Timer1
	while ((SYSCTL->PRGPIO  & RCGC_GPIOF)  == 0);   // Wait until both are ready
	while ((SYSCTL->PRTIMER & RCGC_TIMER1) == 0);

	GPIOF->PCTL = (GPIOF->PCTL & ~PCTL_PF2_MASK) | PCTL_PF2_T1CCP0;
	GPIOF->DIR |= BLUE_LED;                         // Output, for when pwm_set() drives it as a GPIO
	GPIOF->DEN |= BLUE_LED;                         // Digital pin; AFSEL is left to pwm_set()

	TIMER1->CTL  &= ~CTL_TAEN;                      // Stop Timer1A while configuring
	TIMER1->CFG   = CFG_16BIT;
	TIMER1->TAMR  = TAMR_PWM;
	TIMER1->CTL  |= CTL_TAPWML;                     // Inverted: high from the match
	TIMER1->TAPR  = 0;                              // No prescaler: the period fits in 16 bits
	TIMER1->TAILR = PERIOD - 1;
	pwm_set(0);                                     // Start off
	TIMER1->CTL  |= CTL_TAEN;                       // Start; the pin toggles by itself

	SysTick_Config(SystemCoreClock / 1000);         // SysTick interrupt every 1 ms, for delay_ms()

	while (1)                                       // Fade up, then down: about 2 s per breath
	{
		for (uint32_t level = 0; level < LEVEL_FULL; level++) {
			pwm_set(level);
			delay_ms(STEP_MS);
		}
		for (uint32_t level = LEVEL_FULL; level > 0; level--) {
			pwm_set(level);
			delay_ms(STEP_MS);
		}
	}
}
