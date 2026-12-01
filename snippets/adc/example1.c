#include "TM4C123.h"

volatile uint32_t adc_value;

int main(void)
{
	SYSCTL->RCGCGPIO |= (1U << 4) | (1U << 5);      // Clocks to Port E (PE3 = AIN0) and Port F (LED)
	SYSCTL->RCGCADC  |= (1U << 0);                  // Clock to ADC0
	while ((SYSCTL->PRGPIO & 0x30) != 0x30);        // Wait until Ports E and F are ready
	while ((SYSCTL->PRADC & (1U << 0)) == 0);       // Wait until ADC0 is ready

	GPIOE->AFSEL |= (1U << 3);                      // PE3: alternate function
	GPIOE->DEN   &= ~(1U << 3);                     // Not digital
	GPIOE->AMSEL |= (1U << 3);                      // Analog
	GPIOE->DIR   &= ~(1U << 3);                     // Input (a don't-care once AMSEL is set)

	ADC0->ACTSS  &= ~(1U << 3);                     // Sequencer 3 off while configuring
	ADC0->EMUX   &= ~0xF000;                        // Sequencer 3 trigger (bits 15:12) = 0: software
	ADC0->SSMUX3  = 0;                              // Input: channel 0 (AIN0)
	ADC0->SSCTL3  = (1U << 1) | (1U << 2);          // END0, IE0: one sample, then set the flag
	ADC0->ACTSS  |= (1U << 3);                      // Sequencer 3 on

	GPIOF->DIR |= (1U << 3);                        // Green LED (PF3) out
	GPIOF->DEN |= (1U << 3);

	while (1)
	{
		ADC0->PSSI = (1U << 3);                     // Start a conversion on sequencer 3
		while ((ADC0->RIS & (1U << 3)) == 0);       // Wait until it's done
		adc_value = ADC0->SSFIFO3;                  // Read the result
		ADC0->ISC = (1U << 3);                      // Clear the done flag

		if (adc_value >= 2048)                      // 12 bits: 0 to 4095, so 2048 is about 1.65 V
			GPIOF->DATA |= (1U << 3);               // Above half: green on
		else
			GPIOF->DATA &= ~(1U << 3);              // Below half: green off
	}
}
