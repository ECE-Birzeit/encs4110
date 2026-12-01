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

// One nibble on D7-D4 with an enable pulse: three bytes to the backpack.
// Backpack pins: P0 = RS, P1 = RW, P2 = EN, P3 = backlight, P4-P7 = D4-D7
void LCD_SendNibble(uint8_t nibble, uint8_t rs)
{
	uint8_t out = (nibble << 4) | rs | (1 << 3);    // Backlight (P3) stays on in every byte

	I2C0_Write(0x27, out);                          // Data and RS settle, EN low
	I2C0_Write(0x27, out | (1 << 2));               // EN (P2) high
	I2C0_Write(0x27, out);                          // EN low: the LCD latches the nibble
}

void LCD_Command(uint8_t cmd)
{
	LCD_SendNibble(cmd >> 4,   0);                  // Upper nibble, RS = 0
	LCD_SendNibble(cmd & 0x0F, 0);                  // Lower nibble
	if (cmd <= 0x02)                                // Clear and Home take 1.6 ms
		delay_ms(2);
}

void LCD_Data(uint8_t ch)
{
	LCD_SendNibble(ch >> 4,   (1 << 0));            // Upper nibble, RS (P0) = 1
	LCD_SendNibble(ch & 0x0F, (1 << 0));            // Lower nibble
}

void LCD_Init(void)
{
	delay_ms(50);                                   // Let the LCD power up

	LCD_SendNibble(0x03, 0);                        // Three 0x3s...
	delay_ms(5);
	LCD_SendNibble(0x03, 0);
	delay_ms(1);
	LCD_SendNibble(0x03, 0);
	delay_ms(1);
	LCD_SendNibble(0x02, 0);                        // ...then 0x2: 4-bit mode
	delay_ms(1);

	LCD_Command(0x28);                              // 4-bit, 2 lines, 5x8 dots
	LCD_Command(0x0C);                              // Display on, cursor off
	LCD_Command(0x06);                              // Cursor moves right
	LCD_Command(0x01);                              // Clear
}

void LCD_SetCursor(uint8_t row, uint8_t col)
{
	LCD_Command((row == 0 ? 0x80 : 0xC0) + col);
}

void LCD_Print(const char *str)
{
	while (*str)
		LCD_Data(*str++);
}

void LCD_PrintNumber(uint32_t n)
{
	char digits[10];
	int  i = 0;

	do {                                            // Collect the digits, last one first
		digits[i++] = '0' + n % 10;
		n /= 10;
	} while (n > 0);

	while (i > 0)                                   // Send them first one first
		LCD_Data(digits[--i]);
}

int main(void)
{
	uint32_t count = 0;

	SYSCTL->RCGCGPIO |= (1 << 5);                   // Clock to Port F
	while ((SYSCTL->PRGPIO & (1 << 5)) == 0);
	GPIOF->DIR |= (1 << 1);                         // Red LED (PF1) out: on if the LCD doesn't answer
	GPIOF->DEN |= (1 << 1);

	SysTick_Config(SystemCoreClock / 1000);         // SysTick every 1 ms: the clock for delay_ms()
	I2C0_Init();

	if (I2C0_Write(0x27, (1 << 3)) != 0)            // Backlight on. No answer: nothing at 0x27
	{
		GPIOF->DATA |= (1 << 1);
		while (1);                                  // Stop here: check the wiring and the address
	}

	LCD_Init();
	LCD_SetCursor(0, 0);
	LCD_Print("ENCS4110 Lab");
	LCD_SetCursor(1, 0);
	LCD_Print("Count: ");

	while (1)
	{
		LCD_SetCursor(1, 7);                        // Just after "Count: "
		LCD_PrintNumber(count++);
		delay_ms(500);
	}
}
