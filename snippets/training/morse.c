#include "TM4C123.h"
#include "uart.h"                               // uart.c and uart.h from Experiment 10

// Morse code for A-Z, then 0-9: '.' is a dot, '-' a dash
static const char *const MORSE[36] = {
	".-",   "-...", "-.-.", "-..",  ".",    "..-.", "--.",  "....", "..",   // A-I
	".---", "-.-",  ".-..", "--",   "-.",   "---",  ".--.", "--.-", ".-.",  // J-R
	"...",  "-",    "..-",  "...-", ".--",  "-..-", "-.--", "--..",         // S-Z
	"-----", ".----", "..---", "...--", "....-",                            // 0-4
	".....", "-....", "--...", "---..", "----."                             // 5-9
};

volatile uint32_t unit_ms = 120;                // One unit, from the knob: watch it

// The line typed in PuTTY, the elements still to send, the dots and dashes
// tapped so far, the times you measure: your design

char Decode(const char *pattern)
{
	// The letter or digit whose code is pattern ("-." gives 'N'), or '?' if none
	return '?';
}

void PORTS_Config(void)
{
	// Port F: the onboard RGB LED (PF1-PF3), SW1 (PF4) and SW2 (PF0)
}

void Interrupt_Config(void)
{
	// SW1 on both edges (you time the press and the release), SW2 on the falling edge.
	// In Port F and in the NVIC.
}

void UART_Config(void)
{
	// UART0_Init() from Experiment 10, then its receive interrupt: IM bit 4, and the NVIC
}

void ADC_Config(void)
{
	// The potentiometer on PE3 (AIN0): analog pin, sequencer 3,
	// continuous sampling, interrupt after every conversion (Experiment 9)
}

void Timer_Config(void)
{
	// Timer0A: 32-bit one-shot, with its interrupt. Loaded and started for each
	// element of the sending: on for 1 or 3 units, off for 1, 3 or 7.
}

void UART0_Handler(void)
{
	// A character from PuTTY: echo it, keep it in the line, and on Enter start sending.

	UART0->ICR = (1 << 4);
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// This element is over: the LED for the next one, and start the timer again. Or done.
}

void GPIOF_Handler(void)
{
	// SW1 pressed or released: note the time (and debounce). SW2: print the speed.
}

void ADC0SS3_Handler(void)
{
	// A new reading is in SSFIFO3: the unit, 60-240 ms

	ADC0->ISC = (1 << 3);
}

void SysTick_Handler(void)
{
	// A 1 ms tick: the time, the debouncing, and the gap since the last release.
	// 3 units: the letter is over, print it. 7 units: print a space.
}

int main(void)
{
	PORTS_Config();
	Interrupt_Config();
	UART_Config();
	ADC_Config();
	Timer_Config();

	while (1)                                       // All the work happens in the handlers
	{
	}
}
