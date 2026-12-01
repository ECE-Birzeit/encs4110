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

void ADC_Config(void)
{
	// The potentiometer on PE3 (AIN0): analog pin, sequencer 3,
	// continuous sampling, interrupt after every conversion (Experiment 9)
}

void Timer_Config(void)
{
	// Timer0A: for the peak hold. How will it know 1 s has passed since the peak?
}

void ADC0SS3_Handler(void)
{
	// A new reading is in SSFIFO3. How many LEDs? Which RGB colour? Is it a new peak?

	ADC0->ISC = (1 << 3);
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// The peak has been held long enough.
}

int main(void)
{
	PORTS_Config();
	ADC_Config();
	Timer_Config();

	while (1)                                       // All the work happens in the handlers
	{
	}
}
// #endregion yours
// #endregion full
