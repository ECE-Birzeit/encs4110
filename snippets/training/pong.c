#include "TM4C123.h"

volatile uint32_t score[2];                 // Left (SW1) and right (SW2) player

// Where the ball is, which way it's going, whose serve it is, the state of the game: your design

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
	// Timer0A: periodic, one ball step per time-out. Faster after every return.
}

void GPIOF_Handler(void)
{
	// SW1 or SW2: a serve, a return (the ball is on that player's LED), or a miss (it isn't).
	// And debounce.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// Move the ball one LED. Did it just leave a player's end? Then the other player scores.
}

void ADC0SS3_Handler(void)
{
	// A new reading is in SSFIFO3. The starting speed, used for each serve.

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
	ADC_Config();
	Timer_Config();

	while (1)                                       // All the work happens in the handlers
	{
	}
}
