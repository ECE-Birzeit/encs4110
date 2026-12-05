#include "TM4C123.h"
#include "uart.h"                               // uart.c and uart.h from Experiment 10

#define N 6                                     // The grid: rows A-F, columns 1-6

volatile uint8_t ship[N][N];                    // 0 = water, 1-3 = which ship is there
volatile uint8_t shot[N][N];                    // 1 = already shot at
volatile uint32_t shots_left;                   // Watch these
volatile uint32_t ships_left;

static const uint8_t LENGTH[3] = {3, 2, 2};     // Ship 1 is 3 cells long, ships 2 and 3 are 2

// The line being typed, the state of the game, the random seed: your design

void PlaceShips(void)
{
	// Clear the grid, then put each ship at a random place, across or down,
	// inside the grid and not touching a cell another ship already uses
}

void PrintGrid(int reveal)
{
	// Send the grid over UART: '.' not shot, 'o' a miss, 'X' a hit,
	// and with reveal, '#' for ship cells that weren't hit
}

void Shoot(int row, int col)
{
	// Mark the shot, answer "miss", "hit" or "hit and sunk!", count down,
	// flash the RGB LED, and end the game on a win or the last shot
}

void PORTS_Config(void)
{
	// Port F: the onboard RGB LED (PF1-PF3), SW1 (PF4) and SW2 (PF0)
	// Four LEDs on PD0-PD3 or PC4-PC7 (on Port C, change only bits 4-7)
}

void Interrupt_Config(void)
{
	// SW1 and SW2: falling-edge interrupts, in Port F and in the NVIC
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
	// Timer0A: one-shot, 300 ms, turns the RGB LED off after a shot.
	// Timer1A: periodic, blinks the RGB LED when a game is over.
}

void UART0_Handler(void)
{
	// A character from PuTTY: echo it, keep it, and on Enter read the shot ("C4" or "c4")

	UART0->ICR = (1 << 4);
}

void GPIOF_Handler(void)
{
	// SW1: a new game, with the number of shots from the knob. SW2: reveal the ships.
	// And debounce.
}

void TIMER0A_Handler(void)
{
	TIMER0->ICR = (1 << 0);

	// The 300 ms flash is over: RGB LED off
}

void TIMER1A_Handler(void)
{
	TIMER1->ICR = (1 << 0);

	// Game over: toggle green (won) or red (out of shots)
}

void ADC0SS3_Handler(void)
{
	// A new reading is in SSFIFO3: 10-15 shots, used when SW1 starts a game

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
	UART_Config();
	ADC_Config();
	Timer_Config();

	while (1)                                       // All the work happens in the handlers
	{
	}
}
