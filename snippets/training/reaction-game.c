// #region full
#include "TM4C123.h"

// ============================================================================
// Provided: the board. You shouldn't need to change anything in this part.
// ============================================================================

#define RED    (1 << 1)                     // PF1
#define BLUE   (1 << 2)                     // PF2
#define GREEN  (1 << 3)                     // PF3

volatile uint32_t ms;                       // Milliseconds since reset: read it, don't write it

void on_press(int button);                  // Yours, below: called once per press, 0 = SW1, 1 = SW2

// Light exactly these LEDs and no others: set_leds(GREEN), set_leds(RED | GREEN), set_leds(0)
void set_leds(uint32_t leds)
{
	GPIOF->DATA = (GPIOF->DATA & ~0x0E) | (leds & 0x0E);
}

// Buttons, debounced as in the Lab Note "Debouncing with SysTick", Example 2
const uint32_t pin[2] = { (1 << 4), (1 << 0) };     // SW1 = PF4, SW2 = PF0
volatile uint32_t up_ms[2];

void GPIOF_Handler(void)
{
	for (int b = 0; b < 2; b++)
		if (GPIOF->MIS & pin[b])
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM &= ~pin[b];           // Ignore this button's bounces until SysTick unmasks it
			up_ms[b] = 0;
			on_press(b);
		}
}

void SysTick_Handler(void)                  // Every 1 ms
{
	ms++;
	for (int b = 0; b < 2; b++)
	{
		if (GPIOF->IM & pin[b])
			continue;
		if ((GPIOF->DATA & pin[b]) == 0)
			up_ms[b] = 0;
		else if (++up_ms[b] == 20)          // Released and quiet for 20 ms: listen again
		{
			GPIOF->ICR = pin[b];
			GPIOF->IM |= pin[b];
		}
	}
}

void board_init(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);                   // Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->LOCK = 0x4C4F434B;                       // Unlock PF0 (SW2)
	GPIOF->CR  |= (1 << 0);
	GPIOF->LOCK = 0;

	GPIOF->DIR |= 0x0E;                             // LEDs out
	GPIOF->DIR &= ~((1 << 4) | (1 << 0));           // Buttons in, with pull-ups
	GPIOF->PUR |= (1 << 4) | (1 << 0);
	GPIOF->DEN |= 0x0E | (1 << 4) | (1 << 0);

	GPIOF->IS  &= ~((1 << 4) | (1 << 0));           // Falling edge: a press
	GPIOF->IBE &= ~((1 << 4) | (1 << 0));
	GPIOF->IEV &= ~((1 << 4) | (1 << 0));
	GPIOF->ICR  = (1 << 4) | (1 << 0);
	GPIOF->IM  |= (1 << 4) | (1 << 0);
	NVIC_EnableIRQ(GPIOF_IRQn);

	SysTick_Config(SystemCoreClock / 1000);         // The 1 ms clock
	NVIC_SetPriority(SysTick_IRQn, 0);              // Same priority as the buttons
}

// ============================================================================
// Yours
// ============================================================================
// #region yours
// Watch these in the Watch window
volatile uint32_t reaction;                 // The last reaction time, ms
volatile uint32_t best;                     // The best so far, ms (0 = none yet)
volatile uint32_t false_starts;

// The game's states: add the ones from the diagram
enum { IDLE } state = IDLE;


void on_press(int button)
{
	// What a press does depends on the state: start a round, react, or a false start
	(void)button;
}

void TIMER1A_Handler(void)
{
	TIMER1->ICR = (1 << 0);                 // The random wait is over

	// Your code
}

int main(void)
{
	board_init();

	// Set up Timer1A here (Experiment 7): 32-bit, one-shot, with its interrupt.
	// Load it and start it when a round starts, not here.

	while (1)
	{
	}
}
// #endregion yours
// #endregion full
