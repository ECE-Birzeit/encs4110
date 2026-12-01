#include "TM4C123.h"

#define RCGC_GPIOB       (1 << 1)       // RCGCGPIO bit for Port B (I2C0 pins)
#define RCGC_GPIOF       (1 << 5)       // RCGCGPIO bit for Port F (LED)
#define RCGC_I2C0        (1 << 0)       // RCGCI2C bit for I2C0

#define I2C0SCL          (1 << 2)       // PB2
#define I2C0SDA          (1 << 3)       // PB3
#define PCTL_PB23_MASK   (0xFF << 8)    // PB2's and PB3's fields in GPIOB->PCTL: bits 15:8
#define PCTL_PB23_I2C0   (0x33 << 8)    // 3 selects I2C0SCL and I2C0SDA

#define RED_LED          (1 << 1)       // PF1: on if the LCD doesn't answer

#define MCR_MFE          (1 << 4)       // MCR: master function enable
#define MTPR_100KHZ      24             // MTPR: 50 MHz / (2 * (6 + 4) * 100 kHz) - 1
#define MCS_RUN          (1 << 0)       // MCS written: send
#define MCS_START        (1 << 1)       // MCS written: START first
#define MCS_STOP         (1 << 2)       // MCS written: STOP after
#define MCS_BUSY         (1 << 0)       // MCS read: transfer in progress
#define MCS_ERROR        (1 << 1)       // MCS read: no ACK

#define LCD_ADDR         0x27           // The backpack's I2C address
#define LCD_BL           (1 << 3)       // Backpack pin P3: backlight

volatile uint32_t ms;                   // Milliseconds since reset, counted by SysTick

void SysTick_Handler(void)
{
	ms++;
}

void delay_ms(uint32_t n)               // Never call it from an interrupt handler
{
	uint32_t start = ms;
	while (ms - start < n);
}

void I2C0_Init(void)
{
	SYSCTL->RCGCI2C  |= RCGC_I2C0;                  // Clock to I2C0
	SYSCTL->RCGCGPIO |= RCGC_GPIOB;                 // Clock to Port B
	while ((SYSCTL->PRGPIO & RCGC_GPIOB) == 0);     // Wait until both are ready
	while ((SYSCTL->PRI2C  & RCGC_I2C0)  == 0);

	GPIOB->AFSEL |= I2C0SCL | I2C0SDA;              // Driven by a peripheral...
	GPIOB->PCTL   = (GPIOB->PCTL & ~PCTL_PB23_MASK) | PCTL_PB23_I2C0;   // ...I2C0
	GPIOB->ODR   |= I2C0SDA;                        // SDA open drain (not SCL)
	GPIOB->DEN   |= I2C0SCL | I2C0SDA;

	I2C0->MCR  = MCR_MFE;                           // I2C0 is a master
	I2C0->MTPR = MTPR_100KHZ;                       // SCL at 100 kHz
}

// Send one byte to the device at addr. Returns 0 if it answered (ACK), -1 if not.
int I2C0_Write(uint8_t addr, uint8_t data)
{
	I2C0->MSA = addr << 1;                          // Address in bits 7:1; bit 0 = 0: write
	I2C0->MDR = data;
	I2C0->MCS = MCS_STOP | MCS_START | MCS_RUN;     // START, address, data, STOP

	while ((I2C0->MCS & MCS_BUSY) == 0);            // BUSY rises a few cycles after the write...
	while (I2C0->MCS & MCS_BUSY);                   // ...and falls when the byte is done

	return (I2C0->MCS & MCS_ERROR) ? -1 : 0;
}

int main(void)
{
	SYSCTL->RCGCGPIO |= RCGC_GPIOF;
	while ((SYSCTL->PRGPIO & RCGC_GPIOF) == 0);
	GPIOF->DIR |= RED_LED;
	GPIOF->DEN |= RED_LED;

	SysTick_Config(SystemCoreClock / 1000);         // SysTick every 1 ms: the clock for delay_ms()
	I2C0_Init();

	while (1)
	{
		if (I2C0_Write(LCD_ADDR, LCD_BL) != 0)      // Backlight on
			GPIOF->DATA |= RED_LED;                 // No answer at LCD_ADDR: red LED on
		delay_ms(500);

		I2C0_Write(LCD_ADDR, 0);                    // Backlight off
		delay_ms(500);
	}
}
