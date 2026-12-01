#include "TM4C123.h"

volatile uint32_t adc_value;
volatile float temp;

void ADC0SS3_Handler(void)
{
	adc_value = ADC0->SSFIFO3 & 0xFFF;                      // The 12-bit result
	temp = 147.5f - (75 * 3.3f * adc_value) / 4096;         // Degrees Celsius (datasheet formula)
	ADC0->ISC = (1U << 3);                                  // Clear sequencer 3's interrupt flag
}

int main(void)
{
	SYSCTL->RCGCADC |= (1U << 0);                   // Clock to ADC0
	while ((SYSCTL->PRADC & (1U << 0)) == 0);       // Wait until it's ready

	ADC0->ACTSS  &= ~(1U << 3);                     // Sequencer 3 off while configuring
	ADC0->EMUX   |= 0xF000;                         // Sequencer 3 trigger (bits 15:12) = 0xF: always
	ADC0->SSMUX3  = 0;                              // Channel field unused: TS0 picks the sensor
	ADC0->SSCTL3  = (1U << 1) | (1U << 2) | (1U << 3);  // END0, IE0, TS0: one sensor sample, then interrupt

	ADC0->IM |= (1U << 3);                          // Sequencer 3 interrupt...
	NVIC_EnableIRQ(ADC0SS3_IRQn);                   // ...and in the NVIC

	ADC0->ACTSS |= (1U << 3);                       // Sequencer 3 on

	while (1)                                       // The handler does the work
	{
	}
}
