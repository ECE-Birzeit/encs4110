// #region full
#include "TM4C123.h"

// #region yours
// ============================================================================
// Yours
// ============================================================================
void PORTS_Config(void)
{
	// Port F: the onboard RGB LED (PF1-PF3) and the buttons you use
	// Four LEDs on PD0-PD3 or PC4-PC7 (on Port C, change only bits 4-7)
}

void Interrupt_Config(void)
{
	// SW1 and SW2: falling-edge interrupts, in Port F and in the NVIC
}

void ADC_Config(void)
{
	// The potentiometer on PE3 (AIN0): analog pin, sequencer 3,
	// continuous sampling, interrupt after every conversion (Experiment 9)
}

void Timer_Config(void)
{
	// Timer0A: periodic, one step of the pattern per time-out
}

void GPIOF_Handler(void)
{
	// SW1: the next pattern. SW2: pause or resume, keeping the position. And debounce.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// One step of the current pattern.
}

void ADC0SS3_Handler(void)
{
	// A new reading is in SSFIFO3. The speed: a new TAILR, but only if it changed by more than the noise margin.

	ADC0->ISC = (1 << 3);
}

void SysTick_Handler(void)
{
	// A 1 ms tick: the debouncing (see the Lab Note "Debouncing with SysTick")
}

int main(void)
{
	PORTS_Config();
	Interrupt_Config();
	Timer_Config();
	ADC_Config();

	while (1)                                       // All the work happens in the handlers
	{
	}
}
// #endregion yours
// #endregion full
