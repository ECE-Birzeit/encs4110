#include "TM4C123.h"

volatile uint32_t ms;                               // Milliseconds since reset, counted by SysTick

void SysTick_Handler(void)
{
	ms++;
}

void delay_ms(uint32_t n)                           // Never call it from an interrupt handler
{
	uint32_t start = ms;
	while (ms - start < n);
}

void I2C0_Init(void)
{
	SYSCTL->RCGCI2C  |= (1 << 0);                   // Clock to I2C0
	SYSCTL->RCGCGPIO |= (1 << 1);                   // Clock to Port B
	while ((SYSCTL->PRGPIO & (1 << 1)) == 0);       // Wait until both are ready
	while ((SYSCTL->PRI2C  & (1 << 0)) == 0);

	GPIOB->AFSEL |= (1 << 2) | (1 << 3);            // PB2 (SCL) and PB3 (SDA): a peripheral...
	GPIOB->PCTL   = (GPIOB->PCTL & ~(0xFF << 8)) | (0x33 << 8);   // ...I2C0: 3 in both pins' fields
	GPIOB->ODR   |= (1 << 3);                       // SDA open drain (not SCL)
	GPIOB->DEN   |= (1 << 2) | (1 << 3);

	I2C0->MCR  = (1 << 4);                          // MFE: I2C0 is a master
	I2C0->MTPR = 24;                                // SCL at 100 kHz: 50 MHz / (20 * 100 kHz) - 1
}

// Send one byte to the device at addr. Returns 0 if it answered (ACK), -1 if not.
int I2C0_Write(uint8_t addr, uint8_t data)
{
	I2C0->MSA = addr << 1;                          // Address in bits 7:1; bit 0 = 0: write
	I2C0->MDR = data;
	I2C0->MCS = (1 << 2) | (1 << 1) | (1 << 0);     // STOP, START, RUN: START, address, data, STOP

	while ((I2C0->MCS & (1 << 0)) == 0);            // BUSY rises a few cycles after the write...
	while (I2C0->MCS & (1 << 0));                   // ...and falls when the byte is done

	return (I2C0->MCS & (1 << 1)) ? -1 : 0;         // ERROR: the device didn't answer
}

int main(void)
{
	SYSCTL->RCGCGPIO |= (1 << 5);                   // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->DIR |= (1 << 1);                         // Red LED (PF1) out: on if the LCD doesn't answer
	GPIOF->DEN |= (1 << 1);

	SysTick_Config(SystemCoreClock / 1000);         // SysTick every 1 ms: the clock for delay_ms()
	I2C0_Init();

	while (1)
	{
		if (I2C0_Write(0x27, (1 << 3)) != 0)        // Backpack pin P3 high: backlight on
			GPIOF->DATA |= (1 << 1);                // No answer at 0x27: red LED on
		delay_ms(500);

		I2C0_Write(0x27, 0);                        // All pins low: backlight off
		delay_ms(500);
	}
}
